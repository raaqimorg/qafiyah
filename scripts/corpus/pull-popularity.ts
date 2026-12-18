#!/usr/bin/env bun

import { join } from 'node:path';

import { Config, Console, Effect, FileSystem, Option, Redacted, Result, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { HttpClient, HttpClientRequest } from 'effect/http';

import { CheckFailed } from '../lib/errors';
import { decodeJson } from '../lib/json';
import { runScript } from '../lib/run-script';

import {
  loadSql,
  pageViewerCountQuery,
  pageViewerCountRows,
  sharpJumps,
  type PageViewerCount,
} from './popularity-load';

const QUERY_URL = 'https://us.posthog.com/api/projects/478049/query/';
const WINDOW_DAYS = 365;
const PAGE_ROWS = 50_000;
const DIR = 'reports/corpus/popularity';

const PreviousPull = Schema.Array(
  Schema.Struct({ slug: Schema.String, viewerCount: Schema.Number })
);

const fromResult = <A>(result: Result.Result<A, string>) =>
  Result.isFailure(result)
    ? Effect.fail(new CheckFailed({ message: result.failure }))
    : Effect.succeed(result.success);

const page = (key: Redacted.Redacted, afterSlug: string) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const query = yield* fromResult(pageViewerCountQuery(afterSlug, WINDOW_DAYS, PAGE_ROWS));
    const response = yield* HttpClientRequest.post(QUERY_URL).pipe(
      HttpClientRequest.bearerToken(key),
      HttpClientRequest.bodyJsonUnsafe({ query: { kind: 'HogQLQuery', query } }),
      client.execute
    );
    const text = yield* response.text;
    if (response.status < 200 || response.status >= 300) {
      return yield* new CheckFailed({ message: `PostHog answered ${response.status}: ${text}` });
    }
    const body = yield* decodeJson(Schema.Unknown, text);
    return yield* fromResult(pageViewerCountRows(body));
  });

const allPages = (key: Redacted.Redacted) =>
  Effect.gen(function* () {
    const rows: PageViewerCount[] = [];
    let batch = yield* page(key, '');
    while (batch.length > 0) {
      rows.push(...batch);
      const last = batch.at(-1);
      batch = batch.length < PAGE_ROWS || last === undefined ? [] : yield* page(key, last.slug);
    }
    return rows;
  });

const pullPopularity = Command.make(
  'pull-popularity',
  {
    acceptJumps: Flag.Boolean('accept-jumps').pipe(
      Flag.withDescription('Write the counts even when some poem pages jumped sharply'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* ({ acceptJumps }) {
    const fs = yield* FileSystem.FileSystem;
    const configured = yield* Config.option(Config.Redacted('POSTHOG_PERSONAL_API_KEY'));
    if (Option.isNone(configured) || Redacted.value(configured.value) === '') {
      return yield* new CheckFailed({
        message: 'POSTHOG_PERSONAL_API_KEY is not set, run bun run secrets:pull',
      });
    }
    const key = configured.value;
    const rows = yield* allPages(key);
    yield* fs.makeDirectory(DIR, { recursive: true });
    const previousPath = join(DIR, 'poem-popularity.json');
    const previousRows = (yield* fs.exists(previousPath))
      ? yield* decodeJson(PreviousPull, yield* fs.readFileString(previousPath))
      : [];
    const previous = new Map(previousRows.map((row) => [row.slug, row.viewerCount]));
    const jumps = sharpJumps(previous, rows);
    if (jumps.length > 0 && !acceptJumps) {
      return yield* new CheckFailed({
        message: [
          ...jumps.map((jump) => `${jump.slug}: viewer count ${jump.before} → ${jump.after}`),
          `${jumps.length} poem pages jumped sharply since the last pull. Check them in PostHog, then run again with --accept-jumps.`,
        ].join('\n'),
      });
    }
    const out = join(DIR, 'poem-popularity.sql');
    yield* fs.writeFileString(out, loadSql(rows));
    yield* fs.writeFileString(previousPath, `${JSON.stringify(rows)}\n`);
    const viewerCount = rows.reduce((sum, row) => sum + row.viewerCount, 0);
    yield* Console.log(
      `${rows.length} poem pages, a viewer count of ${viewerCount} in all, written to ${out}`
    );
  })
);

runScript(Command.run(pullPopularity, { version: '1' }));
