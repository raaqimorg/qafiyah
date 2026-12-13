#!/usr/bin/env bun

import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import Anthropic from '@anthropic-ai/sdk';

import { ROOT } from '../lib/root';

import { JUDGE_SYSTEM, parseScores, type VerseScore } from './poem-translation-judge';
import { parseReply, type TranslatedVerse } from './poem-translation-reply';
import {
  PIECE_VERSES,
  pieces,
  titleIsFirstHalf,
  userMessage,
  type SourcePoem,
} from './poem-translation-request';
import { sqliteSchema } from './translation-load';

const FILE = resolve(ROOT, 'data/translations/translations.sqlite');
const REPORTS = resolve(ROOT, 'reports/translations');
const PROMPT = resolve(ROOT, 'scripts/corpus/poem-translation-prompt.txt');
const LOCALE = 'en';
const MODEL = 'claude-haiku-5-5';
const JUDGE_MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS = 32000;
const JUDGE_MAX_TOKENS = 16000;
const JUDGE_VERSES = 12;
const JUDGE_WORKERS = 8;
const MAX_BATCH_BYTES = 200 * 1024 * 1024;
const MAX_BATCH_REQUESTS = 100_000;
const MAX_ATTEMPTS = 4;
const RETRY_PIECE_VERSES = 20;
const SLUG = /^[A-Za-z0-9]+$/;
const DOLLARS_PER_TOKEN = {
  input: 0.05 / 1e6,
  cacheWrite: 0.0625 / 1e6,
  cacheRead: 0.005 / 1e6,
  output: 0.25 / 1e6,
} as const;

const STATE_SCHEMA = `
CREATE TABLE IF NOT EXISTS translation_batches (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  collected_at TEXT
);
CREATE TABLE IF NOT EXISTS translation_batch_poems (
  batch_id TEXT NOT NULL,
  poem_slug TEXT NOT NULL,
  piece_verses INTEGER NOT NULL DEFAULT ${PIECE_VERSES},
  PRIMARY KEY (batch_id, poem_slug)
);`;

const SLUGS_SQL = `
SELECT p.slug
FROM poems p JOIN poets pt ON pt.id = p.poet_id
WHERE NOT p.is_hidden AND NOT pt.is_hidden AND p.recension_of_id IS NULL
ORDER BY md5(p.slug)`;

function poemsSql(slugs: readonly string[]): string {
  return `
SELECT json_build_object('slug', p.slug, 'title', p.title, 'poet', pt.name, 'era', e.name, 'meter', m.name,
  'verses', (SELECT json_agg(json_build_object('position', pv.position, 'content', v.content) ORDER BY pv.position)
             FROM poem_verses pv JOIN verses v ON v.id = pv.verse_id WHERE pv.poem_id = p.id))
FROM poems p JOIN poets pt ON pt.id = p.poet_id JOIN eras e ON e.id = p.era_id JOIN meters m ON m.id = p.meter_id
WHERE p.slug IN (${slugs.map((slug) => `'${slug}'`).join(', ')})`;
}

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

function sourcePoems(slugs: readonly string[]): Map<string, SourcePoem> {
  if (slugs.some((slug) => !SLUG.test(slug))) fail('a poem slug has an unexpected character');
  if (slugs.length === 0) return new Map();
  return new Map(
    query(poemsSql(slugs)).map((line) => {
      const poem = JSON.parse(line) as SourcePoem;
      return [poem.slug, { ...poem, verses: poem.verses ?? [] }] as const;
    })
  );
}

function openDatabase(): Database {
  if (!existsSync(FILE)) fail(`${FILE} does not exist; run bun run corpus:translations init`);
  const db = new Database(FILE);
  db.run(sqliteSchema());
  db.run(STATE_SCHEMA);
  const columns = db
    .query<{ name: string }, []>('PRAGMA table_info(translation_batch_poems)')
    .all()
    .map((column) => column.name);
  if (!columns.includes('piece_verses'))
    db.run(
      `ALTER TABLE translation_batch_poems ADD COLUMN piece_verses INTEGER NOT NULL DEFAULT ${PIECE_VERSES}`
    );
  return db;
}

function slugSet(db: Database, sql: string): Set<string> {
  return new Set(
    db
      .query<{ slug: string }, []>(sql)
      .all()
      .map((row) => row.slug)
  );
}

async function submit(count: number): Promise<void> {
  const db = openDatabase();
  const done = slugSet(
    db,
    `SELECT poem_slug AS slug FROM poem_translations WHERE locale = '${LOCALE}'`
  );
  const open = slugSet(
    db,
    'SELECT poem_slug AS slug FROM translation_batch_poems JOIN translation_batches b ON b.id = batch_id WHERE b.collected_at IS NULL'
  );
  const spent = slugSet(
    db,
    `SELECT poem_slug AS slug FROM translation_batch_poems GROUP BY poem_slug HAVING count(*) >= ${MAX_ATTEMPTS}`
  );
  const tried = slugSet(db, 'SELECT DISTINCT poem_slug AS slug FROM translation_batch_poems');
  const chosen = query(SLUGS_SQL)
    .filter((slug) => !done.has(slug) && !open.has(slug) && !spent.has(slug))
    .slice(0, count);
  if (chosen.length === 0) {
    console.log('every poem is translated, waiting in a batch, or out of attempts');
    return;
  }
  const system = await Bun.file(PROMPT).text();
  const poems = sourcePoems(chosen);
  const requests: Anthropic.Messages.Batches.BatchCreateParams.Request[] = [];
  const included: { slug: string; pieceVerses: number }[] = [];
  let bytes = 0;
  for (const slug of chosen) {
    const poem = poems.get(slug);
    if (poem === undefined || poem.verses.length === 0) continue;
    const pieceVerses = tried.has(slug) ? RETRY_PIECE_VERSES : PIECE_VERSES;
    const poemRequests = pieces(poem, pieceVerses).map((piece) => ({
      custom_id: piece.id,
      params: {
        model: MODEL,
        max_tokens: MAX_TOKENS,
        thinking: { type: 'disabled' as const },
        system: [
          { type: 'text' as const, text: system, cache_control: { type: 'ephemeral' as const } },
        ],
        messages: [{ role: 'user' as const, content: userMessage(piece) }],
      },
    }));
    const poemBytes = poemRequests.reduce(
      (sum, request) => sum + JSON.stringify(request).length * 2,
      0
    );
    if (
      bytes + poemBytes > MAX_BATCH_BYTES ||
      requests.length + poemRequests.length > MAX_BATCH_REQUESTS
    )
      break;
    requests.push(...poemRequests);
    included.push({ slug, pieceVerses });
    bytes += poemBytes;
  }
  const batch = await new Anthropic().messages.batches.create({ requests });
  db.transaction(() => {
    db.run('INSERT INTO translation_batches (id, created_at) VALUES (?, ?)', [
      batch.id,
      new Date().toISOString(),
    ]);
    const insert = db.prepare(
      'INSERT INTO translation_batch_poems (batch_id, poem_slug, piece_verses) VALUES (?, ?, ?)'
    );
    for (const { slug, pieceVerses } of included) insert.run(batch.id, slug, pieceVerses);
  })();
  db.close();
  console.log(
    `submitted ${batch.id}: ${included.length} poems in ${requests.length} requests, at most ${(bytes / 1024 / 1024).toFixed(1)} MB`
  );
}

type Collected = {
  readonly translated: number;
  readonly failed: readonly string[];
  readonly dollars: number;
};

function poemRows(
  poem: SourcePoem,
  pieceVerses: number,
  replies: ReadonlyMap<string, string>
): { title: string; verses: TranslatedVerse[] } | string {
  const needsTitle = !titleIsFirstHalf(poem);
  const verses: TranslatedVerse[] = [];
  let title = '';
  for (const [index, piece] of pieces(poem, pieceVerses).entries()) {
    const text = replies.get(piece.id);
    if (text === undefined) return `${piece.id} has no reply`;
    const reply = parseReply(piece, text, needsTitle && index === 0);
    if (!reply.ok) return `${piece.id}: ${reply.problems.slice(0, 3).join('; ')}`;
    if (index === 0) title = reply.title;
    verses.push(...reply.verses);
  }
  const first = verses[0]?.content.split('*')[0] ?? '';
  return { title: needsTitle ? title : first.replace(/[,;:]+$/, ''), verses };
}

async function collectBatch(
  db: Database,
  client: Anthropic,
  id: string
): Promise<Collected | null> {
  const batch = await client.messages.batches.retrieve(id);
  if (batch.processing_status !== 'ended') {
    console.log(
      `${id}: ${batch.processing_status}, ${batch.request_counts.processing} requests still running`
    );
    return null;
  }
  const replies = new Map<string, string>();
  let dollars = 0;
  for await (const result of await client.messages.batches.results(id)) {
    if (result.result.type !== 'succeeded') continue;
    const { message } = result.result;
    dollars +=
      message.usage.input_tokens * DOLLARS_PER_TOKEN.input +
      (message.usage.cache_creation_input_tokens ?? 0) * DOLLARS_PER_TOKEN.cacheWrite +
      (message.usage.cache_read_input_tokens ?? 0) * DOLLARS_PER_TOKEN.cacheRead +
      message.usage.output_tokens * DOLLARS_PER_TOKEN.output;
    if (message.stop_reason !== 'end_turn') continue;
    replies.set(
      result.custom_id,
      message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
    );
  }
  const done = slugSet(
    db,
    `SELECT poem_slug AS slug FROM poem_translations WHERE locale = '${LOCALE}'`
  );
  const rows = db
    .query<{ slug: string; pieceVerses: number }, [string]>(
      'SELECT poem_slug AS slug, piece_verses AS pieceVerses FROM translation_batch_poems WHERE batch_id = ?'
    )
    .all(id)
    .filter((row) => !done.has(row.slug));
  const poems = sourcePoems(rows.map((row) => row.slug));
  const failed: string[] = [];
  let translated = 0;
  db.transaction(() => {
    const poemInsert = db.prepare(
      'INSERT OR REPLACE INTO poem_translations (poem_slug, locale, title) VALUES (?, ?, ?)'
    );
    const verseDelete = db.prepare(
      'DELETE FROM poem_translation_verses WHERE poem_slug = ? AND locale = ?'
    );
    const verseInsert = db.prepare(
      'INSERT INTO poem_translation_verses (poem_slug, locale, position, content) VALUES (?, ?, ?, ?)'
    );
    for (const { slug, pieceVerses } of rows) {
      const poem = poems.get(slug);
      const translation =
        poem === undefined
          ? `${slug} is no longer in the database`
          : poemRows(poem, pieceVerses, replies);
      if (typeof translation === 'string') {
        failed.push(translation);
        continue;
      }
      poemInsert.run(slug, LOCALE, translation.title);
      verseDelete.run(slug, LOCALE);
      for (const verse of translation.verses)
        verseInsert.run(slug, LOCALE, verse.position, verse.content);
      translated += 1;
    }
    db.run('UPDATE translation_batches SET collected_at = ? WHERE id = ?', [
      new Date().toISOString(),
      id,
    ]);
  })();
  return { translated, failed, dollars };
}

async function collect(again: boolean): Promise<void> {
  const db = openDatabase();
  const client = new Anthropic();
  const open = db
    .query<{ id: string }, []>(
      `SELECT id FROM translation_batches ${again ? '' : 'WHERE collected_at IS NULL'} ORDER BY created_at`
    )
    .all();
  if (open.length === 0) console.log('no batch is waiting');
  for (const { id } of open) {
    const collected = await collectBatch(db, client, id);
    if (collected === null) continue;
    console.log(
      `${id}: ${collected.translated} poems translated, ${collected.failed.length} failed, $${collected.dollars.toFixed(2)}`
    );
    for (const problem of collected.failed.slice(0, 10)) console.log(`  ${problem}`);
  }
  db.close();
}

async function judgePoem(
  client: Anthropic,
  poem: SourcePoem,
  english: ReadonlyMap<number, string>
): Promise<VerseScore[]> {
  const verses = poem.verses.slice(0, JUDGE_VERSES).map((verse) => ({
    position: verse.position,
    arabic: verse.content,
    english: english.get(verse.position) ?? '(missing)',
  }));
  const message = await client.messages
    .stream({
      model: JUDGE_MODEL,
      max_tokens: JUDGE_MAX_TOKENS,
      system: JUDGE_SYSTEM,
      messages: [
        { role: 'user', content: JSON.stringify({ poet: poem.poet, title: poem.title, verses }) },
      ],
    })
    .finalMessage();
  const text = message.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('');
  return parseScores(text) ?? fail(`the judge reply for ${poem.slug} is not the expected JSON`);
}

async function judge(id: string, count: number): Promise<void> {
  const db = openDatabase();
  const slugs = db
    .query<{ slug: string }, [string, string, number]>(
      `SELECT b.poem_slug AS slug FROM translation_batch_poems b
       JOIN poem_translations t ON t.poem_slug = b.poem_slug AND t.locale = ?
       WHERE b.batch_id = ? ORDER BY random() LIMIT ?`
    )
    .all(LOCALE, id, count)
    .map((row) => row.slug);
  if (slugs.length === 0) fail(`${id} has no translated poems; run collect first`);
  const english = new Map<string, Map<number, string>>();
  for (const slug of slugs)
    english.set(
      slug,
      new Map(
        db
          .query<{ position: number; content: string }, [string, string]>(
            'SELECT position, content FROM poem_translation_verses WHERE poem_slug = ? AND locale = ?'
          )
          .all(slug, LOCALE)
          .map((row) => [row.position, row.content] as const)
      )
    );
  db.close();
  const poems = sourcePoems(slugs);
  const client = new Anthropic();
  const scores = new Map<string, VerseScore[]>();
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < slugs.length) {
      const slug = slugs[next] ?? '';
      next += 1;
      const poem = poems.get(slug);
      if (poem !== undefined)
        scores.set(slug, await judgePoem(client, poem, english.get(slug) ?? new Map()));
    }
  };
  await Promise.all(Array.from({ length: JUDGE_WORKERS }, worker));
  const all = [...scores.values()].flat();
  const points = all.reduce((sum, verse) => sum + verse.score, 0);
  await mkdir(REPORTS, { recursive: true });
  const out = join(REPORTS, `judge-${id}.json`);
  await Bun.write(out, JSON.stringify(Object.fromEntries(scores), null, 2));
  console.log(
    `${id}: ${scores.size} poems, ${all.length} verses, ${((100 * points) / (2 * all.length)).toFixed(1)}%, ${all.filter((verse) => verse.score === 0).length} wrong; notes in ${relative(ROOT, out)}`
  );
}

function positiveNumber(text: string | undefined): number {
  const value = Number(text);
  return Number.isInteger(value) && value > 0 ? value : fail(USAGE);
}

const USAGE =
  'usage: translate-poems.ts submit <poems> | collect | recollect | judge <batch id> <poems>';
const [mode, first, second] = Bun.argv.slice(2);
const MODES: Readonly<Record<string, () => Promise<void>>> = {
  submit: async () => await submit(positiveNumber(first)),
  collect: async () => await collect(false),
  recollect: async () => await collect(true),
  judge: async () => await judge(first ?? fail(USAGE), positiveNumber(second)),
};
await (MODES[mode ?? ''] ?? (() => fail(USAGE)))();
