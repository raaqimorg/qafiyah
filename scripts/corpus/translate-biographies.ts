#!/usr/bin/env bun

import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import Anthropic from '@anthropic-ai/sdk';

import { ROOT } from '../lib/root';

import {
  BIOGRAPHY_JUDGE_SYSTEM,
  biographyMessage,
  biographyWithoutSources,
  parseBiography,
  parseBiographyScore,
  type BiographyScore,
  type SourceBiography,
} from './biography-translation';
import { sqliteSchema } from './translation-load';

const FILE = resolve(ROOT, 'data/translations/translations.sqlite');
const REPORTS = resolve(ROOT, 'reports/translations');
const PROMPT = resolve(ROOT, 'scripts/corpus/biography-translation-prompt.txt');
const LOCALE = 'en';
const MODEL = 'claude-haiku-5-5';
const JUDGE_MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS = 16000;
const JUDGE_MAX_TOKENS = 4000;
const JUDGE_WORKERS = 8;
const MAX_ATTEMPTS = 3;
const SLUG = /^[A-Za-z0-9]+$/;
const DOLLARS_PER_TOKEN = {
  input: 0.05 / 1e6,
  cacheWrite: 0.0625 / 1e6,
  cacheRead: 0.005 / 1e6,
  output: 0.25 / 1e6,
} as const;

const STATE_SCHEMA = `
CREATE TABLE IF NOT EXISTS biography_translation_batches (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  collected_at TEXT
);
CREATE TABLE IF NOT EXISTS biography_translation_batch_poets (
  batch_id TEXT NOT NULL,
  poet_slug TEXT NOT NULL,
  PRIMARY KEY (batch_id, poet_slug)
);`;

const BIOGRAPHIES_SQL = `
SELECT json_build_object('slug', p.slug, 'name', p.name, 'era', e.name, 'biography', p.biography)
FROM poets p JOIN eras e ON e.id = p.era_id
WHERE NOT p.is_hidden AND coalesce(p.biography, '') <> ''
ORDER BY md5(p.slug)`;

type DatabaseBiography = {
  readonly slug: string;
  readonly name: string;
  readonly era: string;
  readonly biography: string;
};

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

function slugSet(db: Database, sql: string): Set<string> {
  return new Set(
    db
      .query<{ slug: string }, []>(sql)
      .all()
      .map((row) => row.slug)
  );
}

function sourceBiographies(db: Database): Map<string, SourceBiography> {
  const names = new Map(
    db
      .query<{ slug: string; name: string; nickname: string | null }, [string]>(
        'SELECT poet_slug AS slug, name, nickname FROM poet_translations WHERE locale = ?'
      )
      .all(LOCALE)
      .map((row) => [row.slug, row] as const)
  );
  const biographies = new Map<string, SourceBiography>();
  for (const line of query(BIOGRAPHIES_SQL)) {
    const poet = JSON.parse(line) as DatabaseBiography;
    const english = names.get(poet.slug);
    const biography = biographyWithoutSources(poet.biography);
    if (english === undefined || biography === '') continue;
    biographies.set(poet.slug, {
      slug: poet.slug,
      name: poet.name,
      englishName: english.name,
      englishNickname: english.nickname ?? '',
      era: poet.era,
      biography,
    });
  }
  return biographies;
}

async function submit(count: number): Promise<void> {
  const db = openDatabase();
  const done = slugSet(
    db,
    `SELECT poet_slug AS slug FROM poet_translations WHERE locale = '${LOCALE}' AND biography IS NOT NULL`
  );
  const open = slugSet(
    db,
    'SELECT poet_slug AS slug FROM biography_translation_batch_poets JOIN biography_translation_batches b ON b.id = batch_id WHERE b.collected_at IS NULL'
  );
  const spent = slugSet(
    db,
    `SELECT poet_slug AS slug FROM biography_translation_batch_poets GROUP BY poet_slug HAVING count(*) >= ${MAX_ATTEMPTS}`
  );
  const chosen = [...sourceBiographies(db).values()]
    .filter(
      (biography) =>
        !done.has(biography.slug) && !open.has(biography.slug) && !spent.has(biography.slug)
    )
    .slice(0, count);
  if (chosen.length === 0) {
    console.log('every biography is translated, waiting in a batch, or out of attempts');
    return;
  }
  if (chosen.some((biography) => !SLUG.test(biography.slug)))
    fail('a poet slug has an unexpected character');
  const system = await Bun.file(PROMPT).text();
  const batch = await new Anthropic().messages.batches.create({
    requests: chosen.map((biography) => ({
      custom_id: biography.slug,
      params: {
        model: MODEL,
        max_tokens: MAX_TOKENS,
        thinking: { type: 'adaptive' as const },
        output_config: { effort: 'low' as const },
        system: [
          { type: 'text' as const, text: system, cache_control: { type: 'ephemeral' as const } },
        ],
        messages: [{ role: 'user' as const, content: biographyMessage(biography) }],
      },
    })),
  });
  db.transaction(() => {
    db.run('INSERT INTO biography_translation_batches (id, created_at) VALUES (?, ?)', [
      batch.id,
      new Date().toISOString(),
    ]);
    const insert = db.prepare(
      'INSERT INTO biography_translation_batch_poets (batch_id, poet_slug) VALUES (?, ?)'
    );
    for (const biography of chosen) insert.run(batch.id, biography.slug);
  })();
  db.close();
  console.log(`submitted ${batch.id}: ${chosen.length} biographies`);
}

async function collect(): Promise<void> {
  const db = openDatabase();
  const client = new Anthropic();
  const open = db
    .query<{ id: string }, []>(
      'SELECT id FROM biography_translation_batches WHERE collected_at IS NULL ORDER BY created_at'
    )
    .all();
  if (open.length === 0) console.log('no batch is waiting');
  const sources = open.length === 0 ? new Map<string, SourceBiography>() : sourceBiographies(db);
  for (const { id } of open) {
    const batch = await client.messages.batches.retrieve(id);
    if (batch.processing_status !== 'ended') {
      console.log(
        `${id}: ${batch.processing_status}, ${batch.request_counts.processing} requests still running`
      );
      continue;
    }
    const failed: string[] = [];
    const biographies: { slug: string; biography: string }[] = [];
    let dollars = 0;
    for await (const result of await client.messages.batches.results(id)) {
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
      const source = sources.get(result.custom_id);
      if (source === undefined) {
        failed.push(`${result.custom_id}: the poet has no biography to translate anymore`);
        continue;
      }
      if (message.stop_reason !== 'end_turn') {
        failed.push(`${result.custom_id}: stopped at ${message.stop_reason ?? 'nothing'}`);
        continue;
      }
      const reply = parseBiography(
        source,
        message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
      );
      if (reply.ok) biographies.push({ slug: source.slug, biography: reply.biography });
      else failed.push(`${source.slug}: ${reply.problems.join('; ')}`);
    }
    db.transaction(() => {
      const update = db.prepare(
        'UPDATE poet_translations SET biography = ? WHERE poet_slug = ? AND locale = ?'
      );
      for (const { slug, biography } of biographies) update.run(biography, slug, LOCALE);
      db.run('UPDATE biography_translation_batches SET collected_at = ? WHERE id = ?', [
        new Date().toISOString(),
        id,
      ]);
    })();
    console.log(
      `${id}: ${biographies.length} biographies translated, ${failed.length} failed, $${dollars.toFixed(2)}`
    );
    for (const problem of failed.slice(0, 10)) console.log(`  ${problem}`);
  }
  db.close();
}

async function judgeBiography(
  client: Anthropic,
  source: SourceBiography | undefined,
  english: string
): Promise<BiographyScore | null> {
  const message = await client.messages
    .stream({
      model: JUDGE_MODEL,
      max_tokens: JUDGE_MAX_TOKENS,
      system: BIOGRAPHY_JUDGE_SYSTEM,
      messages: [
        {
          role: 'user',
          content: JSON.stringify({
            arabic: source?.biography ?? '',
            english,
            english_name: source?.englishName ?? '',
          }),
        },
      ],
    })
    .finalMessage();
  return parseBiographyScore(
    message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
  );
}

async function judge(id: string, count: number): Promise<void> {
  const db = openDatabase();
  const sources = sourceBiographies(db);
  const sample = db
    .query<{ slug: string; biography: string }, [string, string]>(
      `SELECT t.poet_slug AS slug, t.biography FROM biography_translation_batch_poets bp
       JOIN poet_translations t ON t.poet_slug = bp.poet_slug AND t.locale = ?
       WHERE bp.batch_id = ? AND t.biography IS NOT NULL ORDER BY random()`
    )
    .all(LOCALE, id)
    .slice(0, count);
  db.close();
  const client = new Anthropic();
  const scores: { slug: string; score: BiographyScore }[] = [];
  const queue = [...sample];
  await Promise.all(
    Array.from({ length: JUDGE_WORKERS }, async () => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        const score = await judgeBiography(client, sources.get(next.slug), next.biography);
        if (score !== null) scores.push({ slug: next.slug, score });
      }
    })
  );
  await mkdir(REPORTS, { recursive: true });
  const out = join(REPORTS, `biography-judge-${id}.json`);
  await Bun.write(out, JSON.stringify(scores, null, 2));
  const points = scores.reduce((sum, { score }) => sum + score.score, 0);
  console.log(
    `${id}: ${scores.length} biographies, ${((100 * points) / (2 * scores.length)).toFixed(1)}%, ${scores.filter(({ score }) => score.score === 0).length} wrong; notes in ${relative(ROOT, out)}`
  );
}

function positiveNumber(text: string | undefined): number {
  const value = Number(text);
  return Number.isInteger(value) && value > 0 ? value : fail(USAGE);
}

const USAGE =
  'usage: translate-biographies.ts submit <biographies> | collect | judge <batch id> <biographies>';
const [mode, first, second] = Bun.argv.slice(2);
const MODES: Readonly<Record<string, () => Promise<void>>> = {
  submit: async () => await submit(positiveNumber(first)),
  collect: async () => await collect(),
  judge: async () => await judge(first ?? fail(USAGE), positiveNumber(second)),
};
await (MODES[mode ?? ''] ?? (() => fail(USAGE)))();
