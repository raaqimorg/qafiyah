#!/usr/bin/env bun

import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import Anthropic from '@anthropic-ai/sdk';

import { ROOT } from '../lib/root';

import { sqliteSchema } from './translation-load';
import { parseMeaningReply } from './word-meaning-reply';

const FILE = resolve(ROOT, 'data/translations/translations.sqlite');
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

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function query(sql: string): string[] {
  const result = Bun.spawnSync(
    [
      './scripts/dev/compose.sh',
      'exec',
      '-T',
      'db',
      'psql',
      '-U',
      'qafiyah',
      '-d',
      'qafiyah',
    ].concat(['-v', 'ON_ERROR_STOP=1', '-At', '-f', '-']),
    { cwd: ROOT, stdin: Buffer.from(sql), stderr: 'inherit' }
  );
  if (!result.success) fail('psql failed');
  return result.stdout
    .toString()
    .split('\n')
    .filter((line) => line !== '');
}

function openDatabase(): Database {
  if (!existsSync(FILE)) fail(`${FILE} does not exist; run bun run corpus:translations init`);
  const db = new Database(FILE);
  db.run(sqliteSchema());
  db.run(STATE_SCHEMA);
  return db;
}

function wordSet(db: Database, sql: string): Set<string> {
  return new Set(
    db
      .query<{ word: string }, []>(sql)
      .all()
      .map((row) => row.word)
  );
}

async function submit(count: number): Promise<void> {
  const db = openDatabase();
  const waiting = db
    .query<{ id: string }, []>('SELECT id FROM word_meaning_batches WHERE collected_at IS NULL')
    .get();
  if (waiting !== null) fail(`${waiting.id} is still waiting; run collect first`);
  const done = wordSet(db, `SELECT word FROM word_meanings WHERE locale = '${LOCALE}'`);
  const spent = wordSet(
    db,
    `SELECT word FROM word_meaning_batch_words GROUP BY word HAVING count(*) >= ${MAX_ATTEMPTS}`
  );
  const todo = query(WORDS_SQL)
    .filter((word) => !done.has(word) && !spent.has(word))
    .slice(0, count);
  if (todo.length === 0) {
    console.log('every word has a meaning or is out of attempts');
    return;
  }
  const system = await Bun.file(PROMPT).text();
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
  const batch = await new Anthropic().messages.batches.create({ requests });
  db.transaction(() => {
    db.run('INSERT INTO word_meaning_batches (id, created_at, requests) VALUES (?, ?, ?)', [
      batch.id,
      new Date().toISOString(),
      JSON.stringify(Object.fromEntries(groups.map((group, index) => [`words-${index}`, group]))),
    ]);
    const insert = db.prepare(
      'INSERT INTO word_meaning_batch_words (batch_id, word) VALUES (?, ?)'
    );
    for (const word of todo) insert.run(batch.id, word);
  })();
  db.close();
  console.log(`submitted ${batch.id}: ${todo.length} words in ${requests.length} requests`);
}

async function collect(): Promise<void> {
  const db = openDatabase();
  const row = db
    .query<{ id: string; requests: string }, []>(
      'SELECT id, requests FROM word_meaning_batches WHERE collected_at IS NULL'
    )
    .get();
  if (row === null) {
    console.log('no batch is waiting');
    return;
  }
  const client = new Anthropic();
  const batch = await client.messages.batches.retrieve(row.id);
  if (batch.processing_status !== 'ended') {
    console.log(
      `${row.id}: ${batch.processing_status}, ${batch.request_counts.processing} requests still running`
    );
    return;
  }
  const groups = JSON.parse(row.requests) as Readonly<Record<string, readonly string[]>>;
  const problems: string[] = [];
  const replies = new Map<string, string>();
  let dollars = 0;
  for await (const result of await client.messages.batches.results(row.id)) {
    if (result.result.type !== 'succeeded') {
      problems.push(`${result.custom_id}: ${result.result.type}`);
      continue;
    }
    const { message } = result.result;
    dollars +=
      message.usage.input_tokens * DOLLARS_PER_TOKEN.input +
      (message.usage.cache_creation_input_tokens ?? 0) * DOLLARS_PER_TOKEN.cacheWrite +
      (message.usage.cache_read_input_tokens ?? 0) * DOLLARS_PER_TOKEN.cacheRead +
      message.usage.output_tokens * DOLLARS_PER_TOKEN.output;
    if (message.stop_reason !== 'end_turn') {
      problems.push(`${result.custom_id}: stopped at ${message.stop_reason}`);
      continue;
    }
    replies.set(
      result.custom_id,
      message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
    );
  }
  let meaningCount = 0;
  db.transaction(() => {
    const insert = db.prepare(
      'INSERT OR REPLACE INTO word_meanings (word, locale, meaning) VALUES (?, ?, ?)'
    );
    for (const [customId, text] of replies) {
      const reply = parseMeaningReply(groups[customId] ?? [], text);
      problems.push(...reply.problems.map((problem) => `${customId}: ${problem}`));
      for (const { word, meaning } of reply.meanings) insert.run(word, LOCALE, meaning);
      meaningCount += reply.meanings.length;
    }
    db.run('UPDATE word_meaning_batches SET collected_at = ? WHERE id = ?', [
      new Date().toISOString(),
      row.id,
    ]);
  })();
  db.close();
  console.log(
    `${row.id}: ${meaningCount} words given a meaning, ${problems.length} problems, $${dollars.toFixed(2)}`
  );
  for (const problem of problems.slice(0, 10)) console.log(`  ${problem}`);
  if (problems.length > 0) console.log('run submit again to send the words that are still missing');
}

const USAGE = 'usage: translate-words.ts submit <words> | collect';
const count = Number(Bun.argv[3]);
const MODES: Readonly<Record<string, () => Promise<void>>> = {
  submit: async () => {
    if (!Number.isInteger(count) || count < 1) fail(USAGE);
    await submit(count);
  },
  collect: async () => await collect(),
};
await (MODES[Bun.argv[2] ?? ''] ?? (() => fail(USAGE)))();
