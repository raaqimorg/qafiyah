#!/usr/bin/env bun

import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import Anthropic from '@anthropic-ai/sdk';

import { ROOT } from '../lib/root';

import { parsePoetReply, type SourcePoet } from './poet-translation-reply';
import { sqliteSchema } from './translation-load';

const FILE = resolve(ROOT, 'data/translations/translations.sqlite');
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
  'era', e.name, 'death_ce', p.death_ce, 'nameEn', coalesce(t.name, ''))
FROM poets p JOIN eras e ON e.id = p.era_id
LEFT JOIN poet_translations t ON t.poet_id = p.id AND t.locale = 'en'
WHERE NOT p.is_hidden
ORDER BY p.slug`;

type DatabasePoet = SourcePoet & { readonly nameEn: string };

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

function insertPoet(db: Database, slug: string, name: string, nickname: string | null): void {
  db.run(
    'INSERT OR REPLACE INTO poet_translations (poet_slug, locale, name, nickname) VALUES (?, ?, ?, ?)',
    [slug, LOCALE, name, nickname]
  );
}

async function submit(): Promise<void> {
  const db = openDatabase();
  const waiting = db
    .query<{ id: string }, []>('SELECT id FROM poet_translation_batches WHERE collected_at IS NULL')
    .get();
  if (waiting !== null) fail(`${waiting.id} is still waiting; run collect first`);
  const done = new Set(
    db
      .query<{ slug: string }, [string]>(
        'SELECT poet_slug AS slug FROM poet_translations WHERE locale = ?'
      )
      .all(LOCALE)
      .map((row) => row.slug)
  );
  const poets = query(POETS_SQL)
    .map((line) => JSON.parse(line) as DatabasePoet)
    .filter((poet) => !done.has(poet.slug));
  const named = poets.filter((poet) => poet.nameEn !== '');
  db.transaction(() => {
    for (const poet of named) insertPoet(db, poet.slug, poet.nameEn, null);
  })();
  const todo = poets
    .filter((poet) => poet.nameEn === '')
    .map(({ slug, name, nickname, era, death_ce }) => ({ slug, name, nickname, era, death_ce }));
  if (todo.length === 0) {
    console.log(`kept ${named.length} English names from the database; every poet is translated`);
    return;
  }
  const system = await Bun.file(PROMPT).text();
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
  const batch = await new Anthropic().messages.batches.create({ requests });
  db.run('INSERT INTO poet_translation_batches (id, created_at, requests) VALUES (?, ?, ?)', [
    batch.id,
    new Date().toISOString(),
    JSON.stringify(Object.fromEntries(groups.map((group, index) => [`poets-${index}`, group]))),
  ]);
  db.close();
  console.log(
    `kept ${named.length} English names from the database; submitted ${batch.id}: ${todo.length} poets in ${requests.length} requests`
  );
}

async function collect(): Promise<void> {
  const db = openDatabase();
  const row = db
    .query<{ id: string; requests: string }, []>(
      'SELECT id, requests FROM poet_translation_batches WHERE collected_at IS NULL'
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
  const groups = JSON.parse(row.requests) as Readonly<Record<string, readonly SourcePoet[]>>;
  const failed: string[] = [];
  let translated = 0;
  let dollars = 0;
  const replies = new Map<string, string>();
  for await (const result of await client.messages.batches.results(row.id)) {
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
  db.transaction(() => {
    for (const [customId, text] of replies) {
      const reply = parsePoetReply(groups[customId] ?? [], text);
      failed.push(...reply.problems.map((problem) => `${customId}: ${problem}`));
      for (const poet of reply.poets) insertPoet(db, poet.slug, poet.name, poet.nickname);
      translated += reply.poets.length;
    }
    db.run('UPDATE poet_translation_batches SET collected_at = ? WHERE id = ?', [
      new Date().toISOString(),
      row.id,
    ]);
  })();
  db.close();
  console.log(
    `${row.id}: ${translated} poets translated, ${failed.length} problems, $${dollars.toFixed(2)}`
  );
  for (const problem of failed.slice(0, 10)) console.log(`  ${problem}`);
  if (failed.length > 0) console.log('run submit again to send the poets that are still missing');
}

const USAGE = 'usage: translate-poets.ts submit | collect';
const MODES: Readonly<Record<string, () => Promise<void>>> = {
  submit: async () => await submit(),
  collect: async () => await collect(),
};
await (MODES[Bun.argv[2] ?? ''] ?? (() => fail(USAGE)))();
