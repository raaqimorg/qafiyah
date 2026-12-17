#!/usr/bin/env bun

import { API_KEY_HEADER, DEV_API_PORT } from '@qafiyah/config';

import {
  type CaseResult,
  listed,
  median,
  type PoemSearchResult,
  type PoetSearchResult,
  type RelevanceCase,
  rankOf,
  summarize,
} from './relevance-score';

const DEFAULT_CASES_PATH = `${import.meta.dir}/relevance-cases.json`;

function readOption(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

function readOptions(name: string): string[] {
  return process.argv.flatMap((arg, index) => {
    const value = process.argv[index + 1];
    return arg === name && value !== undefined ? [value] : [];
  });
}

const apiUrl = readOption('--api') ?? `http://localhost:${DEV_API_PORT}`;
const savePath = readOption('--save');
const baselinePath = readOption('--baseline');
const apiKey = process.env['STATIC_API_KEY_INTERNAL'];
const casePaths = readOptions('--cases');
const repeat = Number(readOption('--repeat') ?? '1');
if (!Number.isInteger(repeat) || repeat < 1)
  throw new Error('--repeat takes a whole number of 1 or more');

type SearchBody = {
  readonly poems?: { readonly data: readonly PoemSearchResult[]; readonly totalCount: number };
  readonly poets?: { readonly data: readonly PoetSearchResult[]; readonly totalCount: number };
};

async function search(
  query: string
): Promise<{ readonly body: SearchBody; readonly milliseconds: number }> {
  const started = performance.now();
  const res = await fetch(`${apiUrl}/v1/search?${new URLSearchParams({ query }).toString()}`, {
    headers: apiKey === undefined ? {} : { [API_KEY_HEADER]: apiKey },
  });
  if (!res.ok) throw new Error(`search "${query}" answered HTTP ${res.status}`);
  const body = (await res.json()) as SearchBody;
  return { body, milliseconds: Math.round(performance.now() - started) };
}

const cases: RelevanceCase[] = [];
for (const path of casePaths.length === 0 ? [DEFAULT_CASES_PATH] : casePaths) {
  cases.push(...((await Bun.file(path).json()) as RelevanceCase[]));
}

async function timed(
  query: string
): Promise<{ readonly body: SearchBody; readonly milliseconds: number }> {
  if (repeat === 1) return await search(query);
  const first = await search(query);
  const times: number[] = [];
  for (let run = 0; run < repeat; run += 1) times.push((await search(query)).milliseconds);
  return { body: first.body, milliseconds: median(times) };
}

const results: CaseResult[] = [];
for (const entry of cases) {
  const { body, milliseconds } = await timed(entry.query);
  const poems = body.poems?.data ?? [];
  const poets = body.poets?.data ?? [];
  const poemTotalCount = body.poems?.totalCount ?? 0;
  const poetTotalCount = body.poets?.totalCount ?? 0;
  results.push({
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
  });
}

const formatPercent = (part: number, whole: number): string =>
  whole === 0 ? '-' : `${Math.round((part / whole) * 100)}%`;
console.log('group           cases  first   top3  top10    MRR  found');
for (const row of summarize(cases, results)) {
  const ranked = cases.filter(
    (entry) =>
      entry.group === row.group && (entry.expectedPoem ?? entry.expectedPoetSlug) !== undefined
  ).length;
  console.log(
    [
      row.group.padEnd(14),
      String(row.caseCount).padStart(6),
      formatPercent(row.firstCount, ranked).padStart(6),
      formatPercent(row.top3Count, ranked).padStart(6),
      formatPercent(row.top10Count, ranked).padStart(6),
      row.reciprocalRank.toFixed(2).padStart(6),
      formatPercent(row.foundCount, row.caseCount).padStart(6),
    ].join(' ')
  );
}

const latencies = results.map((result) => result.milliseconds).sort((a, b) => a - b);
const percentile = (share: number): number =>
  latencies[Math.min(latencies.length - 1, Math.floor(share * latencies.length))] ?? 0;
console.log(
  `latency: p50 ${percentile(0.5)} ms, p95 ${percentile(0.95)} ms, max ${percentile(1)} ms`
);

const misses = results.filter((result) => {
  const entry = cases.find((candidate) => candidate.id === result.id);
  return (
    entry !== undefined &&
    (result.rank === null
      ? (entry.expectedPoem ?? entry.expectedPoetSlug) !== undefined
      : result.rank > 3)
  );
});
if (misses.length > 0) {
  console.log('\nbelow the top 3:');
  for (const miss of misses) console.log(`  ${miss.id}: ${miss.rank ?? 'not in the first 20'}`);
}

if (baselinePath !== undefined) {
  const baseline = (await Bun.file(baselinePath).json()) as readonly CaseResult[];
  console.log('\nchanged since the baseline:');
  for (const result of results) {
    const before = baseline.find((entry) => entry.id === result.id);
    if (
      before !== undefined &&
      (before.rank !== result.rank || before.isFound !== result.isFound)
    ) {
      console.log(
        `  ${result.id}: ${before.rank ?? (before.isFound ? '-' : 'none')} -> ${result.rank ?? (result.isFound ? '-' : 'none')}`
      );
    }
  }
}

if (savePath !== undefined) await Bun.write(savePath, JSON.stringify(results, null, 1));
