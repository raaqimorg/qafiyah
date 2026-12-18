#!/usr/bin/env bun

import { resolve } from 'node:path';

import { Console, Effect, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';

import { CheckFailed } from '../lib/errors';
import { decodeJson } from '../lib/json';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import {
  anthropic,
  batchResults,
  devDbLines,
  messageDollars,
  messageText,
  nowIso,
  openStore,
  readPrompt,
  TRANSLATIONS_FILE,
} from './translation-store';
import { parseMeaningReply } from './word-meaning-reply';

import type { Database } from 'bun:sqlite';

const PROMPT = resolve(ROOT, 'scripts/corpus/word-meaning-prompt.txt');
const LOCALE = 'en';
const MODEL = 'claude-haiku-5-5';
const MAX_TOKENS = 16000;
const WORDS_PER_REQUEST = 200;
const MAX_ATTEMPTS = 3;
const DOLLARS_PER_TOKEN = {
  input: 0.05 / 1e6,
  cacheWrite: 0.0625 / 1e6,
  cacheRead: 0.005 / 1e6,
  output: 0.25 / 1e6,
} as const;

const STATE_SCHEMA = `
CREATE TABLE IF NOT EXISTS word_meaning_batches (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  collected_at TEXT,
  requests TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS word_meaning_batch_words (
  batch_id TEXT NOT NULL,
  word TEXT NOT NULL,
  PRIMARY KEY (batch_id, word)
);`;

const WORDS_SQL = `
SELECT w.word
FROM words w
WHERE EXISTS (SELECT 1 FROM word_ending_words e WHERE e.word = w.word)
ORDER BY w.use_count DESC, w.word`;

const WordGroups = Schema.Record(Schema.String, Schema.Array(Schema.String));

function wordSet(db: Database, sql: string): Set<string> {
  return new Set(
    db
      .query<{ word: string }, []>(sql)
      .all()
      .map((row) => row.word)
  );
}

const submit = Command.make(
  'submit',
  {
    count: Argument.Int('words').pipe(
      Argument.withDescription('How many words to send'),
      Argument.withSchema(Schema.Int.check(Schema.isGreaterThan(0)))
    ),
  },
  Effect.fn(function* ({ count }) {
    const store = yield* openStore(TRANSLATIONS_FILE, STATE_SCHEMA);
    const waiting = yield* store.sync((db) =>
      db
        .query<{ id: string }, []>('SELECT id FROM word_meaning_batches WHERE collected_at IS NULL')
        .get()
    );
    if (waiting !== null) {
      return yield* new CheckFailed({
        message: `${waiting.id} is still waiting; run collect first`,
      });
    }
    const [done, spent] = yield* store.sync(
      (db) =>
        [
          wordSet(db, `SELECT word FROM word_meanings WHERE locale = '${LOCALE}'`),
          wordSet(
            db,
            `SELECT word FROM word_meaning_batch_words GROUP BY word HAVING count(*) >= ${MAX_ATTEMPTS}`
          ),
        ] as const
    );
    const todo = (yield* devDbLines(WORDS_SQL))
      .filter((word) => !done.has(word) && !spent.has(word))
      .slice(0, count);
    if (todo.length === 0) {
      return yield* Console.log('every word has a meaning or is out of attempts');
    }
    const system = yield* readPrompt(PROMPT);
    const groups = Array.from({ length: Math.ceil(todo.length / WORDS_PER_REQUEST) }, (_, index) =>
      todo.slice(index * WORDS_PER_REQUEST, (index + 1) * WORDS_PER_REQUEST)
    );
    const requests = groups.map((group, index) => ({
      custom_id: `words-${index}`,
      params: {
        model: MODEL,
        max_tokens: MAX_TOKENS,
        thinking: { type: 'disabled' as const },
        system: [
          { type: 'text' as const, text: system, cache_control: { type: 'ephemeral' as const } },
        ],
        messages: [
          {
            role: 'user' as const,
            content: group.map((word, position) => `${position + 1}. ${word}`).join('\n'),
          },
        ],
      },
    }));
    const batch = yield* anthropic((client) => client.messages.batches.create({ requests }));
    const createdAt = yield* nowIso;
    yield* store.sync((db) =>
      db.transaction(() => {
        db.run('INSERT INTO word_meaning_batches (id, created_at, requests) VALUES (?, ?, ?)', [
          batch.id,
          createdAt,
          JSON.stringify(
            Object.fromEntries(groups.map((group, index) => [`words-${index}`, group]))
          ),
        ]);
        const insert = db.prepare(
          'INSERT INTO word_meaning_batch_words (batch_id, word) VALUES (?, ?)'
        );
        for (const word of todo) insert.run(batch.id, word);
      })()
    );
    yield* Console.log(
      `submitted ${batch.id}: ${todo.length} words in ${requests.length} requests`
    );
  }, Effect.scoped)
);

const collect = Command.make(
  'collect',
  {},
  Effect.fn(function* () {
    const store = yield* openStore(TRANSLATIONS_FILE, STATE_SCHEMA);
    const row = yield* store.sync((db) =>
      db
        .query<{ id: string; requests: string }, []>(
          'SELECT id, requests FROM word_meaning_batches WHERE collected_at IS NULL'
        )
        .get()
    );
    if (row === null) return yield* Console.log('no batch is waiting');
    const batch = yield* anthropic((client) => client.messages.batches.retrieve(row.id));
    if (batch.processing_status !== 'ended') {
      return yield* Console.log(
        `${row.id}: ${batch.processing_status}, ${batch.request_counts.processing} requests still running`
      );
    }
    const groups = yield* decodeJson(WordGroups, row.requests);
    const problems: string[] = [];
    const replies = new Map<string, string>();
    let dollars = 0;
    for (const result of yield* batchResults(row.id)) {
      if (result.result.type !== 'succeeded') {
        problems.push(`${result.custom_id}: ${result.result.type}`);
        continue;
      }
      const { message } = result.result;
      dollars += messageDollars(message.usage, DOLLARS_PER_TOKEN);
      if (message.stop_reason !== 'end_turn') {
        problems.push(`${result.custom_id}: stopped at ${message.stop_reason}`);
        continue;
      }
      replies.set(result.custom_id, messageText(message.content));
    }
    const collectedAt = yield* nowIso;
    const meaningCount = yield* store.sync((db) =>
      db.transaction(() => {
        let saved = 0;
        const insert = db.prepare(
          'INSERT OR REPLACE INTO word_meanings (word, locale, meaning) VALUES (?, ?, ?)'
        );
        for (const [customId, text] of replies) {
          const reply = parseMeaningReply(groups[customId] ?? [], text);
          problems.push(...reply.problems.map((problem) => `${customId}: ${problem}`));
          for (const { word, meaning } of reply.meanings) insert.run(word, LOCALE, meaning);
          saved += reply.meanings.length;
        }
        db.run('UPDATE word_meaning_batches SET collected_at = ? WHERE id = ?', [
          collectedAt,
          row.id,
        ]);
        return saved;
      })()
    );
    yield* Console.log(
      [
        `${row.id}: ${meaningCount} words given a meaning, ${problems.length} problems, $${dollars.toFixed(2)}`,
        ...problems.slice(0, 10).map((problem) => `  ${problem}`),
        ...(problems.length > 0
          ? ['run submit again to send the words that are still missing']
          : []),
      ].join('\n')
    );
  }, Effect.scoped)
);

const translateWords = Command.make('translate-words').pipe(
  Command.withSubcommands([submit, collect])
);

runScript(Command.run(translateWords, { version: '1' }));
