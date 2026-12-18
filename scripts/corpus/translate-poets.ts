#!/usr/bin/env bun

import { resolve } from 'node:path';

import { Console, Effect, Schema } from 'effect';
import { Command } from 'effect/cli';

import { CheckFailed } from '../lib/errors';
import { decodeJson } from '../lib/json';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { parsePoetReply } from './poet-translation-reply';
import {
  anthropic,
  batchResults,
  devDbRows,
  nowIso,
  openStore,
  readPrompt,
  TRANSLATIONS_FILE,
} from './translation-store';

import type { Database } from 'bun:sqlite';

const PROMPT = resolve(ROOT, 'scripts/corpus/poet-translation-prompt.txt');
const LOCALE = 'en';
const MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS = 32000;
const POETS_PER_REQUEST = 100;
const DOLLARS_PER_TOKEN = {
  input: 1 / 1e6,
  cacheWrite: 1.25 / 1e6,
  cacheRead: 0.05 / 1e6,
  output: 5 / 1e6,
} as const;

const STATE_SCHEMA = `
CREATE TABLE IF NOT EXISTS poet_translation_batches (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  collected_at TEXT,
  requests TEXT NOT NULL
);`;

const POETS_SQL = `
SELECT json_build_object('slug', p.slug, 'name', p.name, 'nickname', coalesce(p.nickname, ''),
  'era', e.name, 'death_ce', p.death_ce, 'englishName', coalesce(t.name, ''))
FROM poets p JOIN eras e ON e.id = p.era_id
LEFT JOIN poet_translations t ON t.poet_id = p.id AND t.locale = 'en'
WHERE NOT p.is_hidden
ORDER BY p.slug`;

const SourcePoet = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  nickname: Schema.String,
  era: Schema.String,
  death_ce: Schema.NullOr(Schema.Number),
});

const DatabasePoet = Schema.Struct({ ...SourcePoet.fields, englishName: Schema.String });

const PoetGroups = Schema.Record(Schema.String, Schema.Array(SourcePoet));

function insertPoet(db: Database, slug: string, name: string, nickname: string | null): void {
  db.run(
    'INSERT OR REPLACE INTO poet_translations (poet_slug, locale, name, nickname) VALUES (?, ?, ?, ?)',
    [slug, LOCALE, name, nickname]
  );
}

const submit = Command.make(
  'submit',
  {},
  Effect.fn(function* () {
    const store = yield* openStore(TRANSLATIONS_FILE, STATE_SCHEMA);
    const waiting = yield* store.sync((db) =>
      db
        .query<{ id: string }, []>(
          'SELECT id FROM poet_translation_batches WHERE collected_at IS NULL'
        )
        .get()
    );
    if (waiting !== null) {
      return yield* new CheckFailed({
        message: `${waiting.id} is still waiting; run collect first`,
      });
    }
    const done = yield* store.sync(
      (db) =>
        new Set(
          db
            .query<{ slug: string }, [string]>(
              'SELECT poet_slug AS slug FROM poet_translations WHERE locale = ?'
            )
            .all(LOCALE)
            .map((row) => row.slug)
        )
    );
    const poets = (yield* devDbRows(DatabasePoet, POETS_SQL)).filter(
      (poet) => !done.has(poet.slug)
    );
    const named = poets.filter((poet) => poet.englishName !== '');
    yield* store.sync((db) =>
      db.transaction(() => {
        for (const poet of named) insertPoet(db, poet.slug, poet.englishName, null);
      })()
    );
    const todo = poets
      .filter((poet) => poet.englishName === '')
      .map(({ slug, name, nickname, era, death_ce }) => ({ slug, name, nickname, era, death_ce }));
    if (todo.length === 0) {
      return yield* Console.log(
        `kept ${named.length} English names from the database; every poet is translated`
      );
    }
    const system = yield* readPrompt(PROMPT);
    const groups = Array.from({ length: Math.ceil(todo.length / POETS_PER_REQUEST) }, (_, index) =>
      todo.slice(index * POETS_PER_REQUEST, (index + 1) * POETS_PER_REQUEST)
    );
    const requests = groups.map((group, index) => ({
      custom_id: `poets-${index}`,
      params: {
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: [
          { type: 'text' as const, text: system, cache_control: { type: 'ephemeral' as const } },
        ],
        messages: [{ role: 'user' as const, content: JSON.stringify({ poets: group }) }],
      },
    }));
    const batch = yield* anthropic((client) => client.messages.batches.create({ requests }));
    const createdAt = yield* nowIso;
    yield* store.sync((db) =>
      db.run('INSERT INTO poet_translation_batches (id, created_at, requests) VALUES (?, ?, ?)', [
        batch.id,
        createdAt,
        JSON.stringify(Object.fromEntries(groups.map((group, index) => [`poets-${index}`, group]))),
      ])
    );
    yield* Console.log(
      `kept ${named.length} English names from the database; submitted ${batch.id}: ${todo.length} poets in ${requests.length} requests`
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
          'SELECT id, requests FROM poet_translation_batches WHERE collected_at IS NULL'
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
    const groups = yield* decodeJson(PoetGroups, row.requests);
    const failed: string[] = [];
    let translated = 0;
    let dollars = 0;
    const replies = new Map<string, string>();
    for (const result of yield* batchResults(row.id)) {
      if (result.result.type !== 'succeeded') {
        failed.push(`${result.custom_id}: ${result.result.type}`);
        continue;
      }
      const { message } = result.result;
      dollars +=
        message.usage.input_tokens * DOLLARS_PER_TOKEN.input +
        (message.usage.cache_creation_input_tokens ?? 0) * DOLLARS_PER_TOKEN.cacheWrite +
        (message.usage.cache_read_input_tokens ?? 0) * DOLLARS_PER_TOKEN.cacheRead +
        message.usage.output_tokens * DOLLARS_PER_TOKEN.output;
      replies.set(
        result.custom_id,
        message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
      );
    }
    const collectedAt = yield* nowIso;
    yield* store.sync((db) =>
      db.transaction(() => {
        for (const [customId, text] of replies) {
          const reply = parsePoetReply(groups[customId] ?? [], text);
          failed.push(...reply.problems.map((problem) => `${customId}: ${problem}`));
          for (const poet of reply.poets) insertPoet(db, poet.slug, poet.name, poet.nickname);
          translated += reply.poets.length;
        }
        db.run('UPDATE poet_translation_batches SET collected_at = ? WHERE id = ?', [
          collectedAt,
          row.id,
        ]);
      })()
    );
    yield* Console.log(
      [
        `${row.id}: ${translated} poets translated, ${failed.length} problems, $${dollars.toFixed(2)}`,
        ...failed.slice(0, 10).map((problem) => `  ${problem}`),
        ...(failed.length > 0 ? ['run submit again to send the poets that are still missing'] : []),
      ].join('\n')
    );
  }, Effect.scoped)
);

const translatePoets = Command.make('translate-poets').pipe(
  Command.withSubcommands([submit, collect])
);

runScript(Command.run(translatePoets, { version: '1' }));
