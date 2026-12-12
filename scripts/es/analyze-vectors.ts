#!/usr/bin/env bun

import { serviceUrls } from '../dev/service-urls';

import type { RelevanceCase } from './relevance-score';

type Token = readonly [string, number, number, number];
type Vector = { readonly analyzer: string; readonly text: string; readonly tokens: Token[] };
type EsToken = {
  readonly token: string;
  readonly position: number;
  readonly start_offset: number;
  readonly end_offset: number;
};
type Hit<S> = { readonly _source: S };

const POEM_ANALYZERS = [
  'arabic_normalized',
  'arabic_particles_split',
  'arabic_particles_joined',
  'arabic_stemmed',
  'arabic_hamza_kept',
  'arabic_hamza_spelled',
] as const;
const NAME_ANALYZERS = [
  'arabic_normalized',
  'arabic_stemmed',
  'arabic_name_normalized',
  'arabic_name_stemmed',
  'autocomplete_name',
] as const;
const NORMALIZERS = ['arabic_exact', 'arabic_compact'] as const;
const SAMPLE_SEED = 7;
const SAMPLE_TITLES = 400;
const SAMPLE_POETS = 400;
const SAMPLE_POEMS = 40;
const SAMPLE_VERSES = 600;
const OUTPUT_PATH = `${import.meta.dir}/../../crates/search/analysis.vectors.json`;

const admin = new URL(
  process.env['ELASTICSEARCH_URL'] ?? serviceUrls(process.env).elasticsearchAdmin
);
const authorization = `Basic ${btoa(`${decodeURIComponent(admin.username)}:${decodeURIComponent(admin.password)}`)}`;
const origin = admin.origin;

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${origin}${path}`, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} answered HTTP ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

async function analyze(index: string, kind: 'analyzer' | 'normalizer', name: string, text: string) {
  const { tokens } = await post<{ tokens: EsToken[] }>(`/${index}/_analyze`, {
    [kind]: name,
    text,
  });
  const listed: Token[] = tokens.map((token) => [
    token.token,
    token.position,
    token.start_offset,
    token.end_offset,
  ]);
  return { analyzer: name, text, tokens: listed };
}

async function sample<S>(index: string, size: number, fields: readonly string[]): Promise<S[]> {
  const body = {
    size,
    _source: fields,
    query: { function_score: { random_score: { seed: SAMPLE_SEED, field: '_seq_no' } } },
  };
  const found = await post<{ hits: { hits: Hit<S>[] } }>(`/${index}/_search`, body);
  return found.hits.hits.map((hit) => hit._source);
}

const cases: RelevanceCase[] = [];
for (const file of ['relevance-cases.json', 'poet-cases.json']) {
  cases.push(...((await Bun.file(`${import.meta.dir}/${file}`).json()) as RelevanceCase[]));
}
const queries = [...new Set(cases.map((entry) => entry.q))];
const titles = (await sample<{ title: string }>('poems', SAMPLE_TITLES, ['title'])).map(
  (poem) => poem.title
);
const poets = await sample<{ name: string; nickname?: string }>('poets', SAMPLE_POETS, [
  'name',
  'nickname',
]);
const names = poets.flatMap((poet) => (poet.nickname ? [poet.name, poet.nickname] : [poet.name]));
const verses = (await sample<{ content: string }>('poems', SAMPLE_POEMS, ['content']))
  .flatMap((poem) => poem.content.split('\n'))
  .slice(0, SAMPLE_VERSES);

const vectors: Vector[] = [];
for (const text of [...queries, ...titles, ...verses]) {
  for (const name of POEM_ANALYZERS) vectors.push(await analyze('poems', 'analyzer', name, text));
}
for (const text of [...queries, ...names]) {
  for (const name of NAME_ANALYZERS) vectors.push(await analyze('poets', 'analyzer', name, text));
}
for (const text of [...queries, ...titles, ...names]) {
  for (const name of NORMALIZERS) vectors.push(await analyze('poems', 'normalizer', name, text));
}
await Bun.write(OUTPUT_PATH, `${JSON.stringify(vectors)}\n`);
console.log(`${vectors.length} vectors written`);
