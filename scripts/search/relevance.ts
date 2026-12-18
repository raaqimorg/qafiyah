#!/usr/bin/env bun

import { Clock, Config, Console, Effect, FileSystem, Option, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { HttpClient, HttpClientResponse } from 'effect/http';

import { API_KEY_HEADER, DEV_API_PORT } from '@qafiyah/config';

import { readJson } from '../lib/json';
import { runScript } from '../lib/run-script';

import {
  CaseResult,
  listed,
  median,
  PoemSearchResult,
  PoetSearchResult,
  RelevanceCase,
  rankOf,
  summarize,
} from './relevance-score';

const DEFAULT_CASES_PATH = `${import.meta.dir}/relevance-cases.json`;

const SearchBody = Schema.Struct({
  poems: Schema.optionalKey(
    Schema.Struct({ data: Schema.Array(PoemSearchResult), totalCount: Schema.Number })
  ),
  poets: Schema.optionalKey(
    Schema.Struct({ data: Schema.Array(PoetSearchResult), totalCount: Schema.Number })
  ),
});

const formatPercent = (part: number, whole: number): string =>
  whole === 0 ? '-' : `${Math.round((part / whole) * 100)}%`;

const percentileOf = (sorted: readonly number[], share: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0;

const searchWith = (apiUrl: string, apiKey: Option.Option<string>) =>
  Effect.fn('search')(function* (query: string) {
    const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
    const started = yield* Clock.currentTimeMillis;
    const body = yield* client
      .get(`${apiUrl}/v1/search`, {
        urlParams: { query },
        headers: Option.match(apiKey, {
          onNone: () => ({}),
          onSome: (key) => ({ [API_KEY_HEADER]: key }),
        }),
      })
      .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(SearchBody)));
    const ended = yield* Clock.currentTimeMillis;
    return { body, milliseconds: ended - started };
  });

const summaryLines = (cases: readonly RelevanceCase[], results: readonly CaseResult[]) =>
  summarize(cases, results).map((row) => {
    const ranked = cases.filter(
      (entry) =>
        entry.group === row.group && (entry.expectedPoem ?? entry.expectedPoetSlug) !== undefined
    ).length;
    return [
      row.group.padEnd(14),
      String(row.caseCount).padStart(6),
      formatPercent(row.firstCount, ranked).padStart(6),
      formatPercent(row.top3Count, ranked).padStart(6),
      formatPercent(row.top10Count, ranked).padStart(6),
      row.reciprocalRank.toFixed(2).padStart(6),
      formatPercent(row.foundCount, row.caseCount).padStart(6),
    ].join(' ');
  });

const isMiss = (cases: readonly RelevanceCase[]) => (result: CaseResult) => {
  const entry = cases.find((candidate) => candidate.id === result.id);
  if (entry === undefined) return false;
  return result.rank === null
    ? (entry.expectedPoem ?? entry.expectedPoetSlug) !== undefined
    : result.rank > 3;
};

const baselineChanges = (baseline: readonly CaseResult[], results: readonly CaseResult[]) =>
  results.flatMap((result) => {
    const before = baseline.find((entry) => entry.id === result.id);
    if (
      before === undefined ||
      (before.rank === result.rank && before.isFound === result.isFound)
    ) {
      return [];
    }
    const was = before.rank ?? (before.isFound ? '-' : 'none');
    const now = result.rank ?? (result.isFound ? '-' : 'none');
    return [`  ${result.id}: ${was} -> ${now}`];
  });

const relevance = Command.make(
  'search-relevance',
  {
    api: Flag.String('api').pipe(
      Flag.withDescription('The API to query'),
      Flag.withDefault(`http://localhost:${DEV_API_PORT}`)
    ),
    save: Flag.String('save').pipe(Flag.withDescription('Write the results here'), Flag.optional),
    baseline: Flag.String('baseline').pipe(
      Flag.withDescription('Compare with the results saved here'),
      Flag.optional
    ),
    cases: Flag.String('cases').pipe(
      Flag.withDescription('A cases file (repeatable, default relevance-cases.json)'),
      Flag.atLeast(0)
    ),
    repeat: Flag.Int('repeat').pipe(
      Flag.withSchema(Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1)))),
      Flag.withDescription('Time each query this many times and keep the median'),
      Flag.withDefault(1)
    ),
  },
  Effect.fn(function* ({ api, save, baseline, cases: casePaths, repeat }) {
    const apiKey = yield* Config.option(Config.String('STATIC_API_KEY_INTERNAL'));
    const search = searchWith(api, apiKey);
    const paths = casePaths.length === 0 ? [DEFAULT_CASES_PATH] : casePaths;
    const cases = (yield* Effect.forEach(paths, (path) =>
      readJson(Schema.Array(RelevanceCase), path)
    )).flat();

    const timed = (query: string) =>
      repeat === 1
        ? search(query)
        : Effect.gen(function* () {
            const first = yield* search(query);
            const times = yield* Effect.replicateEffect(
              search(query).pipe(Effect.map((run) => run.milliseconds)),
              repeat
            );
            return { body: first.body, milliseconds: median(times) };
          });

    const results = yield* Effect.forEach(cases, (entry) =>
      timed(entry.query).pipe(
        Effect.map(({ body, milliseconds }): CaseResult => {
          const poems = body.poems?.data ?? [];
          const poets = body.poets?.data ?? [];
          const poemTotalCount = body.poems?.totalCount ?? 0;
          const poetTotalCount = body.poets?.totalCount ?? 0;
          return {
            id: entry.id,
            group: entry.group,
            query: entry.query,
            rank: rankOf(entry, poems, poets),
            isFound: poemTotalCount + poetTotalCount > 0,
            totalCount: poemTotalCount + poetTotalCount,
            milliseconds,
            ...listed(poems, poets),
            poemTotalCount,
            poetTotalCount,
          };
        })
      )
    );

    yield* Console.log('group           cases  first   top3  top10    MRR  found');
    yield* Console.log(summaryLines(cases, results).join('\n'));
    const latencies = results.map((result) => result.milliseconds).toSorted((a, b) => a - b);
    yield* Console.log(
      `latency: p50 ${percentileOf(latencies, 0.5)} ms, p95 ${percentileOf(latencies, 0.95)} ms, max ${percentileOf(latencies, 1)} ms`
    );

    const misses = results.filter(isMiss(cases));
    if (misses.length > 0) {
      yield* Console.log(
        [
          '\nbelow the top 3:',
          ...misses.map((miss) => `  ${miss.id}: ${miss.rank ?? 'not in the first 20'}`),
        ].join('\n')
      );
    }

    if (Option.isSome(baseline)) {
      const before = yield* readJson(Schema.Array(CaseResult), baseline.value);
      yield* Console.log(
        ['\nchanged since the baseline:', ...baselineChanges(before, results)].join('\n')
      );
    }

    if (Option.isSome(save)) {
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(save.value, JSON.stringify(results, null, 1));
    }
  })
);

runScript(Command.run(relevance, { version: '1' }));
