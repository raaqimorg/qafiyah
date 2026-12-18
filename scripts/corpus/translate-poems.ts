#!/usr/bin/env bun

import { join, relative, resolve } from 'node:path';

import { Console, Effect, FileSystem, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';

import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { JUDGE_SYSTEM, parseScores, type VerseScore } from './poem-translation-judge';
import { parseReply, type TranslatedVerse } from './poem-translation-reply';
import {
  PIECE_VERSES,
  pieces,
  titleIsFirstPart,
  userMessage,
  type SourcePoem,
} from './poem-translation-request';
import {
  anthropic,
  batchResults,
  devDbLines,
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

import type Anthropic from '@anthropic-ai/sdk';
import type { Database } from 'bun:sqlite';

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
WHERE NOT p.is_hidden AND NOT pt.is_hidden AND p.variant_of_id IS NULL
ORDER BY md5(p.slug)`;

function poemsSql(slugs: readonly string[]): string {
  return `
SELECT json_build_object('slug', p.slug, 'title', p.title, 'poet', pt.name, 'era', e.name, 'meter', m.name,
  'verses', (SELECT json_agg(json_build_object('position', pv.position, 'content', v.content) ORDER BY pv.position)
             FROM poem_verses pv JOIN verses v ON v.id = pv.verse_id WHERE pv.poem_id = p.id))
FROM poems p JOIN poets pt ON pt.id = p.poet_id JOIN eras e ON e.id = p.era_id JOIN meters m ON m.id = p.meter_id
WHERE p.slug IN (${slugs.map((slug) => `'${slug}'`).join(', ')})`;
}

const DatabasePoem = Schema.Struct({
  slug: Schema.String,
  title: Schema.String,
  poet: Schema.String,
  era: Schema.String,
  meter: Schema.String,
  verses: Schema.NullOr(
    Schema.Array(Schema.Struct({ position: Schema.Number, content: Schema.String }))
  ),
});

const positive = Schema.Int.check(Schema.isGreaterThan(0));

const sourcePoems = (slugs: readonly string[]) =>
  Effect.gen(function* () {
    if (slugs.some((slug) => !SLUG.test(slug))) {
      return yield* new CheckFailed({ message: 'a poem slug has an unexpected character' });
    }
    if (slugs.length === 0) return new Map<string, SourcePoem>();
    const rows = yield* devDbRows(DatabasePoem, poemsSql(slugs));
    return new Map<string, SourcePoem>(
      rows.map((poem) => [poem.slug, { ...poem, verses: poem.verses ?? [] }] as const)
    );
  });

const openPoemStore = Effect.gen(function* () {
  const store = yield* openStore(JOBS_FILE, STATE_SCHEMA);
  yield* store.sync((db) => {
    const columns = db
      .query<{ name: string }, []>('PRAGMA table_info(translation_batch_poems)')
      .all()
      .map((column) => column.name);
    if (!columns.includes('piece_verses'))
      db.run(
        `ALTER TABLE translation_batch_poems ADD COLUMN piece_verses INTEGER NOT NULL DEFAULT ${PIECE_VERSES}`
      );
  });
  return store;
});

function slugSet(db: Database, sql: string): Set<string> {
  return new Set(
    db
      .query<{ slug: string }, []>(sql)
      .all()
      .map((row) => row.slug)
  );
}

const TRANSLATED_SQL = `SELECT p.slug FROM poem_translations t JOIN poems p ON p.id = t.poem_id WHERE t.locale = '${LOCALE}'`;

function englishVersesSql(slugs: readonly string[]): string {
  return `
SELECT json_build_object('slug', p.slug, 'position', v.position, 'content', v.content)
FROM poem_translation_verses v JOIN poems p ON p.id = v.poem_id
WHERE v.locale = '${LOCALE}' AND p.slug IN (${slugs.map((slug) => `'${slug}'`).join(', ')})`;
}

const EnglishVerse = Schema.Struct({
  slug: Schema.String,
  position: Schema.Number,
  content: Schema.String,
});

const submit = Command.make(
  'submit',
  {
    count: Argument.Int('poems').pipe(
      Argument.withDescription('How many poems to send'),
      Argument.withSchema(positive)
    ),
  },
  Effect.fn(function* ({ count }) {
    const store = yield* openPoemStore;
    const done = yield* devDbSet(TRANSLATED_SQL);
    const [open, spent, tried] = yield* store.sync(
      (db) =>
        [
          slugSet(
            db,
            'SELECT poem_slug AS slug FROM translation_batch_poems JOIN translation_batches b ON b.id = batch_id WHERE b.collected_at IS NULL'
          ),
          slugSet(
            db,
            `SELECT poem_slug AS slug FROM translation_batch_poems GROUP BY poem_slug HAVING count(*) >= ${MAX_ATTEMPTS}`
          ),
          slugSet(db, 'SELECT DISTINCT poem_slug AS slug FROM translation_batch_poems'),
        ] as const
    );
    const chosen = (yield* devDbLines(SLUGS_SQL))
      .filter((slug) => !done.has(slug) && !open.has(slug) && !spent.has(slug))
      .slice(0, count);
    if (chosen.length === 0) {
      return yield* Console.log('every poem is translated, waiting in a batch, or out of attempts');
    }
    const system = yield* readPrompt(PROMPT);
    const poems = yield* sourcePoems(chosen);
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
    if (requests.length === 0) {
      return yield* Console.log('none of the chosen poems has verses to translate');
    }
    const batch = yield* anthropic((client) => client.messages.batches.create({ requests }));
    const createdAt = yield* nowIso;
    yield* store.sync((db) =>
      db.transaction(() => {
        db.run('INSERT INTO translation_batches (id, created_at) VALUES (?, ?)', [
          batch.id,
          createdAt,
        ]);
        const insert = db.prepare(
          'INSERT INTO translation_batch_poems (batch_id, poem_slug, piece_verses) VALUES (?, ?, ?)'
        );
        for (const { slug, pieceVerses } of included) insert.run(batch.id, slug, pieceVerses);
      })()
    );
    yield* Console.log(
      `submitted ${batch.id}: ${included.length} poems in ${requests.length} requests, at most ${(bytes / 1024 / 1024).toFixed(1)} MB`
    );
  }, Effect.scoped)
);

function poemRows(
  poem: SourcePoem,
  pieceVerses: number,
  replies: ReadonlyMap<string, string>
): { title: string; verses: TranslatedVerse[] } | string {
  const needsTitle = !titleIsFirstPart(poem);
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

const collectBatch = (store: Store, id: string) =>
  Effect.gen(function* () {
    const batch = yield* anthropic((client) => client.messages.batches.retrieve(id));
    if (batch.processing_status !== 'ended') {
      return yield* Console.log(
        `${id}: ${batch.processing_status}, ${batch.request_counts.processing} requests still running`
      );
    }
    const replies = new Map<string, string>();
    let dollars = 0;
    for (const result of yield* batchResults(id)) {
      if (result.result.type !== 'succeeded') continue;
      const { message } = result.result;
      dollars += messageDollars(message.usage, DOLLARS_PER_TOKEN);
      if (message.stop_reason !== 'end_turn') continue;
      replies.set(result.custom_id, messageText(message.content));
    }
    const done = yield* devDbSet(TRANSLATED_SQL);
    const rows = (yield* store.sync((db) =>
      db
        .query<{ slug: string; pieceVerses: number }, [string]>(
          'SELECT poem_slug AS slug, piece_verses AS pieceVerses FROM translation_batch_poems WHERE batch_id = ?'
        )
        .all(id)
    )).filter((row) => !done.has(row.slug));
    const poems = yield* sourcePoems(rows.map((row) => row.slug));
    const failed: string[] = [];
    const translations: { slug: string; title: string; verses: TranslatedVerse[] }[] = [];
    for (const { slug, pieceVerses } of rows) {
      const poem = poems.get(slug);
      const translation =
        poem === undefined
          ? `${slug} is no longer in the database`
          : poemRows(poem, pieceVerses, replies);
      if (typeof translation === 'string') failed.push(translation);
      else translations.push({ slug, ...translation });
    }
    yield* writeTranslations([
      {
        table: 'poem_translations',
        rows: translations.map(({ slug, title }) => ({ poem_slug: slug, locale: LOCALE, title })),
        columns: ['title'],
        mode: 'upsert',
      },
      {
        table: 'poem_translation_verses',
        rows: translations.flatMap(({ slug, verses }) =>
          verses.map((verse) => ({
            poem_slug: slug,
            locale: LOCALE,
            position: verse.position,
            content: verse.content,
          }))
        ),
        columns: ['content'],
        mode: 'replace',
      },
    ]);
    const collectedAt = yield* nowIso;
    yield* store.sync((db) =>
      db.run('UPDATE translation_batches SET collected_at = ? WHERE id = ?', [collectedAt, id])
    );
    yield* Console.log(
      [
        `${id}: ${translations.length} poems translated, ${failed.length} failed, $${dollars.toFixed(2)}`,
        ...failed.slice(0, 10).map((problem) => `  ${problem}`),
      ].join('\n')
    );
  });

const collectAll = (again: boolean) =>
  Effect.gen(function* () {
    const store = yield* openPoemStore;
    const open = yield* store.sync((db) =>
      db
        .query<{ id: string }, []>(
          `SELECT id FROM translation_batches ${again ? '' : 'WHERE collected_at IS NULL'} ORDER BY created_at`
        )
        .all()
    );
    if (open.length === 0) return yield* Console.log('no batch is waiting');
    yield* Effect.forEach(open, ({ id }) => collectBatch(store, id), { discard: true });
  }).pipe(Effect.scoped);

const collect = Command.make('collect', {}, () => collectAll(false));

const recollect = Command.make('recollect', {}, () => collectAll(true));

const judgePoem = (poem: SourcePoem, english: ReadonlyMap<number, string>) =>
  Effect.gen(function* () {
    const verses = poem.verses.slice(0, JUDGE_VERSES).map((verse) => ({
      position: verse.position,
      arabic: verse.content,
      english: english.get(verse.position) ?? '(missing)',
    }));
    const message = yield* anthropic((client) =>
      client.messages
        .stream({
          model: JUDGE_MODEL,
          max_tokens: JUDGE_MAX_TOKENS,
          system: JUDGE_SYSTEM,
          messages: [
            {
              role: 'user',
              content: JSON.stringify({ poet: poem.poet, title: poem.title, verses }),
            },
          ],
        })
        .finalMessage()
    );
    const scores = parseScores(messageText(message.content));
    if (scores === null) {
      return yield* new CheckFailed({
        message: `the judge reply for ${poem.slug} is not the expected JSON`,
      });
    }
    return scores;
  });

const judge = Command.make(
  'judge',
  {
    id: Argument.String('batch-id').pipe(Argument.withDescription('The batch to sample')),
    count: Argument.Int('poems').pipe(
      Argument.withDescription('How many poems to judge'),
      Argument.withSchema(positive)
    ),
  },
  Effect.fn(function* ({ id, count }) {
    const fs = yield* FileSystem.FileSystem;
    const store = yield* openPoemStore;
    const done = yield* devDbSet(TRANSLATED_SQL);
    const slugs = (yield* store.sync((db) =>
      db
        .query<{ slug: string }, [string]>(
          'SELECT poem_slug AS slug FROM translation_batch_poems WHERE batch_id = ? ORDER BY random()'
        )
        .all(id)
        .map((row) => row.slug)
    ))
      .filter((slug) => done.has(slug))
      .slice(0, count);
    if (slugs.some((slug) => !SLUG.test(slug))) {
      return yield* new CheckFailed({ message: 'a poem slug has an unexpected character' });
    }
    const english = new Map<string, Map<number, string>>(
      slugs.map((slug) => [slug, new Map<number, string>()] as const)
    );
    if (slugs.length > 0) {
      for (const verse of yield* devDbRows(EnglishVerse, englishVersesSql(slugs))) {
        english.get(verse.slug)?.set(verse.position, verse.content);
      }
    }
    if (english.size === 0) {
      return yield* new CheckFailed({
        message: `${id} has no translated poems; run collect first`,
      });
    }
    const poems = yield* sourcePoems([...english.keys()]);
    const judged = yield* Effect.forEach(
      [...english],
      ([slug, verses]) => {
        const poem = poems.get(slug);
        return poem === undefined
          ? Effect.succeed([])
          : judgePoem(poem, verses).pipe(Effect.map((scores) => [[slug, scores] as const]));
      },
      { concurrency: JUDGE_WORKERS }
    );
    const scores = new Map<string, readonly VerseScore[]>(judged.flat());
    const all = [...scores.values()].flat();
    const points = all.reduce((sum, verse) => sum + verse.score, 0);
    yield* fs.makeDirectory(REPORTS, { recursive: true });
    const out = join(REPORTS, `judge-${id}.json`);
    yield* fs.writeFileString(out, JSON.stringify(Object.fromEntries(scores), null, 2));
    yield* Console.log(
      `${id}: ${scores.size} poems, ${all.length} verses, ${((100 * points) / (2 * all.length)).toFixed(1)}%, ${all.filter((verse) => verse.score === 0).length} wrong; notes in ${relative(ROOT, out)}`
    );
  }, Effect.scoped)
);

const translatePoems = Command.make('translate-poems').pipe(
  Command.withSubcommands([submit, collect, recollect, judge])
);

runScript(Command.run(translatePoems, { version: '1' }));
