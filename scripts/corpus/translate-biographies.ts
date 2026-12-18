#!/usr/bin/env bun

import { join, relative, resolve } from 'node:path';

import { Console, Effect, FileSystem, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';

import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import {
  BIOGRAPHY_JUDGE_SYSTEM,
  biographyMessage,
  biographyWithoutSources,
  parseBiography,
  parseBiographyScore,
  type BiographyScore,
  type SourceBiography,
} from './biography-translation';
import {
  anthropic,
  batchResults,
  devDbRows,
  devDbSet,
  JOBS_FILE,
  messageDollars,
  messageText,
  nowIso,
  openStore,
  readPrompt,
  type Store,
  writeTranslations,
} from './translation-store';

import type { Database } from 'bun:sqlite';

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
SELECT json_build_object('slug', p.slug, 'name', p.name, 'era', e.name, 'biography', p.biography,
  'english_name', t.name, 'english_nickname', coalesce(t.nickname, ''))
FROM poets p JOIN eras e ON e.id = p.era_id
JOIN poet_translations t ON t.poet_id = p.id AND t.locale = '${LOCALE}'
WHERE NOT p.is_hidden AND coalesce(p.biography, '') <> ''
ORDER BY md5(p.slug)`;

const TRANSLATED_SQL = `SELECT p.slug FROM poet_translations t JOIN poets p ON p.id = t.poet_id WHERE t.locale = '${LOCALE}' AND t.biography IS NOT NULL`;

const englishSql = (slugs: readonly string[]) => `
SELECT json_build_object('slug', p.slug, 'biography', t.biography)
FROM poet_translations t JOIN poets p ON p.id = t.poet_id
WHERE t.locale = '${LOCALE}' AND t.biography IS NOT NULL AND p.slug IN (${slugs.map((slug) => `'${slug}'`).join(', ')})`;

const DatabaseBiography = Schema.Struct({
  slug: Schema.String,
  name: Schema.String,
  era: Schema.String,
  biography: Schema.String,
  english_name: Schema.String,
  english_nickname: Schema.String,
});

const EnglishBiography = Schema.Struct({ slug: Schema.String, biography: Schema.String });

const positive = Schema.Int.check(Schema.isGreaterThan(0));

function slugSet(db: Database, sql: string): Set<string> {
  return new Set(
    db
      .query<{ slug: string }, []>(sql)
      .all()
      .map((row) => row.slug)
  );
}

const sourceBiographies = Effect.gen(function* () {
  const biographies = new Map<string, SourceBiography>();
  for (const poet of yield* devDbRows(DatabaseBiography, BIOGRAPHIES_SQL)) {
    const biography = biographyWithoutSources(poet.biography);
    if (biography === '') continue;
    biographies.set(poet.slug, {
      slug: poet.slug,
      name: poet.name,
      englishName: poet.english_name,
      englishNickname: poet.english_nickname,
      era: poet.era,
      biography,
    });
  }
  return biographies;
});

const submit = Command.make(
  'submit',
  {
    count: Argument.Int('biographies').pipe(
      Argument.withDescription('How many biographies to send'),
      Argument.withSchema(positive)
    ),
  },
  Effect.fn(function* ({ count }) {
    const store = yield* openStore(JOBS_FILE, STATE_SCHEMA);
    const done = yield* devDbSet(TRANSLATED_SQL);
    const [open, spent] = yield* store.sync(
      (db) =>
        [
          slugSet(
            db,
            'SELECT poet_slug AS slug FROM biography_translation_batch_poets JOIN biography_translation_batches b ON b.id = batch_id WHERE b.collected_at IS NULL'
          ),
          slugSet(
            db,
            `SELECT poet_slug AS slug FROM biography_translation_batch_poets GROUP BY poet_slug HAVING count(*) >= ${MAX_ATTEMPTS}`
          ),
        ] as const
    );
    const chosen = [...(yield* sourceBiographies).values()]
      .filter(
        (biography) =>
          !done.has(biography.slug) && !open.has(biography.slug) && !spent.has(biography.slug)
      )
      .slice(0, count);
    if (chosen.length === 0) {
      return yield* Console.log(
        'every biography is translated, waiting in a batch, or out of attempts'
      );
    }
    if (chosen.some((biography) => !SLUG.test(biography.slug))) {
      return yield* new CheckFailed({ message: 'a poet slug has an unexpected character' });
    }
    const system = yield* readPrompt(PROMPT);
    const batch = yield* anthropic((client) =>
      client.messages.batches.create({
        requests: chosen.map((biography) => ({
          custom_id: biography.slug,
          params: {
            model: MODEL,
            max_tokens: MAX_TOKENS,
            thinking: { type: 'adaptive' as const },
            output_config: { effort: 'low' as const },
            system: [
              {
                type: 'text' as const,
                text: system,
                cache_control: { type: 'ephemeral' as const },
              },
            ],
            messages: [{ role: 'user' as const, content: biographyMessage(biography) }],
          },
        })),
      })
    );
    const createdAt = yield* nowIso;
    yield* store.sync((db) =>
      db.transaction(() => {
        db.run('INSERT INTO biography_translation_batches (id, created_at) VALUES (?, ?)', [
          batch.id,
          createdAt,
        ]);
        const insert = db.prepare(
          'INSERT INTO biography_translation_batch_poets (batch_id, poet_slug) VALUES (?, ?)'
        );
        for (const biography of chosen) insert.run(batch.id, biography.slug);
      })()
    );
    yield* Console.log(`submitted ${batch.id}: ${chosen.length} biographies`);
  }, Effect.scoped)
);

const collectBatch = (store: Store, sources: ReadonlyMap<string, SourceBiography>, id: string) =>
  Effect.gen(function* () {
    const batch = yield* anthropic((client) => client.messages.batches.retrieve(id));
    if (batch.processing_status !== 'ended') {
      return yield* Console.log(
        `${id}: ${batch.processing_status}, ${batch.request_counts.processing} requests still running`
      );
    }
    const failed: string[] = [];
    const biographies: { slug: string; biography: string }[] = [];
    let dollars = 0;
    for (const result of yield* batchResults(id)) {
      if (result.result.type !== 'succeeded') {
        failed.push(`${result.custom_id}: ${result.result.type}`);
        continue;
      }
      const { message } = result.result;
      dollars += messageDollars(message.usage, DOLLARS_PER_TOKEN);
      const source = sources.get(result.custom_id);
      if (source === undefined) {
        failed.push(`${result.custom_id}: the poet has no biography to translate anymore`);
        continue;
      }
      if (message.stop_reason !== 'end_turn') {
        failed.push(`${result.custom_id}: stopped at ${message.stop_reason ?? 'nothing'}`);
        continue;
      }
      const reply = parseBiography(source, messageText(message.content));
      if (reply.ok) biographies.push({ slug: source.slug, biography: reply.biography });
      else failed.push(`${source.slug}: ${reply.problems.join('; ')}`);
    }
    yield* writeTranslations([
      {
        table: 'poet_translations',
        rows: biographies.map(({ slug, biography }) => ({
          poet_slug: slug,
          locale: LOCALE,
          biography,
        })),
        columns: ['biography'],
        mode: 'update',
      },
    ]);
    const collectedAt = yield* nowIso;
    yield* store.sync((db) =>
      db.run('UPDATE biography_translation_batches SET collected_at = ? WHERE id = ?', [
        collectedAt,
        id,
      ])
    );
    yield* Console.log(
      [
        `${id}: ${biographies.length} biographies translated, ${failed.length} failed, $${dollars.toFixed(2)}`,
        ...failed.slice(0, 10).map((problem) => `  ${problem}`),
      ].join('\n')
    );
  });

const collect = Command.make(
  'collect',
  {},
  Effect.fn(function* () {
    const store = yield* openStore(JOBS_FILE, STATE_SCHEMA);
    const open = yield* store.sync((db) =>
      db
        .query<{ id: string }, []>(
          'SELECT id FROM biography_translation_batches WHERE collected_at IS NULL ORDER BY created_at'
        )
        .all()
    );
    if (open.length === 0) return yield* Console.log('no batch is waiting');
    const sources = yield* sourceBiographies;
    yield* Effect.forEach(open, ({ id }) => collectBatch(store, sources, id), { discard: true });
  }, Effect.scoped)
);

const judgeBiography = (source: SourceBiography | undefined, english: string) =>
  anthropic((client) =>
    client.messages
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
      .finalMessage()
  ).pipe(Effect.map((message) => parseBiographyScore(messageText(message.content))));

const judge = Command.make(
  'judge',
  {
    id: Argument.String('batch-id').pipe(Argument.withDescription('The batch to sample')),
    count: Argument.Int('biographies').pipe(
      Argument.withDescription('How many biographies to judge'),
      Argument.withSchema(positive)
    ),
  },
  Effect.fn(function* ({ id, count }) {
    const fs = yield* FileSystem.FileSystem;
    const store = yield* openStore(JOBS_FILE, STATE_SCHEMA);
    const sources = yield* sourceBiographies;
    const slugs = yield* store.sync((db) =>
      db
        .query<{ slug: string }, [string]>(
          'SELECT poet_slug AS slug FROM biography_translation_batch_poets WHERE batch_id = ? ORDER BY random()'
        )
        .all(id)
        .map((row) => row.slug)
    );
    if (slugs.some((slug) => !SLUG.test(slug))) {
      return yield* new CheckFailed({ message: 'a poet slug has an unexpected character' });
    }
    const sample =
      slugs.length === 0
        ? []
        : (yield* devDbRows(EnglishBiography, englishSql(slugs))).slice(0, count);
    const judged = yield* Effect.forEach(
      sample,
      (next) =>
        judgeBiography(sources.get(next.slug), next.biography).pipe(
          Effect.map((score) => (score === null ? [] : [{ slug: next.slug, score }]))
        ),
      { concurrency: JUDGE_WORKERS }
    );
    const scores: { slug: string; score: BiographyScore }[] = judged.flat();
    yield* fs.makeDirectory(REPORTS, { recursive: true });
    const out = join(REPORTS, `biography-judge-${id}.json`);
    yield* fs.writeFileString(out, JSON.stringify(scores, null, 2));
    const points = scores.reduce((sum, { score }) => sum + score.score, 0);
    const wrong = scores.filter(({ score }) => score.score === 0).length;
    yield* Console.log(
      `${id}: ${scores.length} biographies, ${((100 * points) / (2 * scores.length)).toFixed(1)}%, ${wrong} wrong; notes in ${relative(ROOT, out)}`
    );
  }, Effect.scoped)
);

const translateBiographies = Command.make('translate-biographies').pipe(
  Command.withSubcommands([submit, collect, judge])
);

runScript(Command.run(translateBiographies, { version: '1' }));
