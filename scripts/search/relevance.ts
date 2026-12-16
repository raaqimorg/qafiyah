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

function option(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  return at < 0 ? undefined : process.argv[at + 1];
}

function options(name: string): string[] {
  return process.argv.flatMap((arg, at) => {
    const value = process.argv[at + 1];
    return arg === name && value !== undefined ? [value] : [];
  });
}

const api = option('--api') ?? `http://localhost:${DEV_API_PORT}`;
const savePath = option('--save');
const baselinePath = option('--baseline');
const key = process.env['STATIC_API_KEY_INTERNAL'];
const casePaths = options('--cases');
const repeat = Number(option('--repeat') ?? '1');
if (!Number.isInteger(repeat) || repeat < 1)
  throw new Error('--repeat takes a whole number of 1 or more');

type SearchBody = {
  readonly poems?: { readonly data: readonly PoemSearchResult[]; readonly totalCount: number };
  readonly poets?: { readonly data: readonly PoetSearchResult[]; readonly totalCount: number };
};

async function search(q: string): Promise<{ readonly body: SearchBody; readonly ms: number }> {
  const started = performance.now();
  const res = await fetch(`${api}/v1/search?${new URLSearchParams({ query: q }).toString()}`, {
    headers: key === undefined ? {} : { [API_KEY_HEADER]: key },
  });
  if (!res.ok) throw new Error(`search "${q}" answered HTTP ${res.status}`);
  const body = (await res.json()) as SearchBody;
  return { body, ms: Math.round(performance.now() - started) };
}

const cases: RelevanceCase[] = [];
for (const path of casePaths.length === 0 ? [DEFAULT_CASES_PATH] : casePaths) {
  cases.push(...((await Bun.file(path).json()) as RelevanceCase[]));
}

async function timed(q: string): Promise<{ readonly body: SearchBody; readonly ms: number }> {
  if (repeat === 1) return await search(q);
  const first = await search(q);
  const times: number[] = [];
  for (let run = 0; run < repeat; run += 1) times.push((await search(q)).ms);
  return { body: first.body, ms: median(times) };
}

const results: CaseResult[] = [];
for (const entry of cases) {
  const { body, ms } = await timed(entry.q);
  const poems = body.poems?.data ?? [];
  const poets = body.poets?.data ?? [];
  const poemsTotal = body.poems?.totalCount ?? 0;
  const poetsTotal = body.poets?.totalCount ?? 0;
  results.push({
    id: entry.id,
    group: entry.group,
    q: entry.q,
    rank: rankOf(entry, poems, poets),
    isFound: poemsTotal + poetsTotal > 0,
    total: poemsTotal + poetsTotal,
    ms,
    ...listed(poems, poets),
    poemsTotal,
    poetsTotal,
  });
}

const percent = (part: number, whole: number): string =>
  whole === 0 ? '-' : `${Math.round((part / whole) * 100)}%`;
console.log('group           cases  first   top3  top10    MRR  found');
for (const row of summarize(cases, results)) {
  const ranked = cases.filter(
    (entry) => entry.group === row.group && (entry.poem ?? entry.poet) !== undefined
  ).length;
  console.log(
    [
      row.group.padEnd(14),
      String(row.cases).padStart(6),
      percent(row.first, ranked).padStart(6),
      percent(row.top3, ranked).padStart(6),
      percent(row.top10, ranked).padStart(6),
      row.reciprocalRank.toFixed(2).padStart(6),
      percent(row.found, row.cases).padStart(6),
    ].join(' ')
  );
}

const latencies = results.map((result) => result.ms).sort((a, b) => a - b);
const at = (share: number): number =>
  latencies[Math.min(latencies.length - 1, Math.floor(share * latencies.length))] ?? 0;
console.log(`latency: p50 ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms`);

const misses = results.filter((result) => {
  const entry = cases.find((candidate) => candidate.id === result.id);
  return (
    entry !== undefined &&
    (result.rank === null ? (entry.poem ?? entry.poet) !== undefined : result.rank > 3)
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
