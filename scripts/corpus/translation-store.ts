import { Database } from 'bun:sqlite';
import { dirname, resolve } from 'node:path';

import Anthropic from '@anthropic-ai/sdk';
import { Effect, FileSystem, Result, Schema, Stream } from 'effect';

import { queryDevDb } from '../lib/dev-db';
import { CheckFailed } from '../lib/errors';
import { decodeJson } from '../lib/json';
import { ROOT } from '../lib/root';

import { writeSql, type Write } from './translation-sql';

export const JOBS_FILE = resolve(ROOT, '.dev/translation-jobs.sqlite');

class SqliteFailed extends Schema.TaggedError<SqliteFailed>()('SqliteFailed', {
  message: Schema.String,
}) {}

class AnthropicFailed extends Schema.TaggedError<AnthropicFailed>()('AnthropicFailed', {
  message: Schema.String,
}) {}

const messageOf = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

export type Store = {
  readonly sync: <A>(work: (db: Database) => A) => Effect.Effect<A, SqliteFailed>;
};

const storeOf = (db: Database): Store => ({
  sync: (work) =>
    Effect.try({
      try: () => work(db),
      catch: (cause) => new SqliteFailed({ message: messageOf(cause) }),
    }),
});

export const openStore = (file: string, stateSchema: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    yield* fs.makeDirectory(dirname(file), { recursive: true });
    const db = yield* Effect.acquireRelease(
      Effect.try({
        try: () => new Database(file, { create: true }),
        catch: (cause) => new SqliteFailed({ message: messageOf(cause) }),
      }),
      (opened) => Effect.sync(() => opened.close())
    );
    const store = storeOf(db);
    yield* store.sync((open) => open.run(stateSchema));
    return store;
  });

export const writeTranslations = (writes: readonly Write[]) =>
  Effect.gen(function* () {
    if (writes.every((write) => write.rows.length === 0)) return;
    const sql = writeSql(writes);
    if (Result.isFailure(sql)) return yield* new CheckFailed({ message: sql.failure });
    yield* queryDevDb(sql.success);
  });

export const devDbSet = (sql: string) =>
  devDbLines(sql).pipe(Effect.map((lines) => new Set(lines)));

export const anthropic = <A>(call: (client: Anthropic) => Promise<A>) =>
  Effect.tryPromise({
    try: () => call(new Anthropic()),
    catch: (cause) => new AnthropicFailed({ message: messageOf(cause) }),
  });

export const batchResults = (id: string) =>
  anthropic((client) => client.messages.batches.results(id)).pipe(
    Effect.flatMap((results) =>
      Stream.runCollect(
        Stream.fromAsyncIterable(
          results,
          (cause) => new AnthropicFailed({ message: messageOf(cause) })
        )
      )
    )
  );

export const devDbLines = (sql: string) =>
  queryDevDb(sql).pipe(Effect.map((text) => text.split('\n').filter((line) => line !== '')));

export const devDbRows = <S extends Schema.Top>(schema: S, sql: string) =>
  devDbLines(sql).pipe(
    Effect.flatMap((lines) => Effect.forEach(lines, (line) => decodeJson(schema, line)))
  );

export const readPrompt = (path: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* fs.readFileString(path);
  });

export const nowIso = Effect.map(
  Effect.clockWith((clock) => clock.currentTimeMillis),
  (millis) => new Date(millis).toISOString()
);

export type TokenPrices = {
  readonly input: number;
  readonly cacheWrite: number;
  readonly cacheRead: number;
  readonly output: number;
};

type MessageUsage = {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_creation_input_tokens: number | null;
  readonly cache_read_input_tokens: number | null;
};

export const messageDollars = (usage: MessageUsage, prices: TokenPrices): number =>
  usage.input_tokens * prices.input +
  (usage.cache_creation_input_tokens ?? 0) * prices.cacheWrite +
  (usage.cache_read_input_tokens ?? 0) * prices.cacheRead +
  usage.output_tokens * prices.output;

export const messageText = (
  content: readonly { readonly type: string; readonly text?: string }[]
): string =>
  content
    .flatMap((block) => (block.type === 'text' && block.text !== undefined ? [block.text] : []))
    .join('');
