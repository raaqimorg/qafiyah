#!/usr/bin/env bun

import { writeFile } from 'node:fs/promises';

import { SQL } from 'bun';

import { serviceUrls } from '../dev/service-urls';

import {
  type Captured,
  type Difference,
  KEPT_HEADERS,
  diffCaptured,
  maskAccountBody,
  percentile,
  summarize,
  type Timing,
} from './compare-core';

type Target = {
  readonly path: string;
  readonly group: string;
  readonly statusOnly?: boolean;
};

type Page = {
  readonly data: readonly Record<string, unknown>[];
  readonly nextCursor?: string | null;
};

const TAXONOMIES = ['meters', 'rhymes', 'eras', 'themes', 'collections', 'poem-types'] as const;
const POEM_FILTERS = [
  ['meter', 'meters'],
  ['theme', 'themes'],
  ['rhyme', 'rhymes'],
  ['era', 'eras'],
  ['collection', 'collections'],
] as const;

function flag(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const BASE_URL_A = flag('--a');
const BASE_URL_B = flag('--b');
const RUN_COUNT = Number(flag('--runs') ?? '10');
const OUTPUT_FILE = flag('--out');
const API_KEY = process.env['STATIC_API_KEY_INTERNAL'] ?? '';

if (
  BASE_URL_A === undefined ||
  BASE_URL_B === undefined ||
  !Number.isInteger(RUN_COUNT) ||
  RUN_COUNT < 1
) {
  console.error('usage: api:compare --a <base url> --b <base url> [--runs 10] [--out file.json]');
  process.exit(2);
}

async function send(
  base: string,
  path: string,
  init: RequestInit = {}
): Promise<Captured & { ms: number }> {
  const started = performance.now();
  const headers = new Headers(init.headers);
  headers.set('x-api-key', API_KEY);
  const response = await fetch(`${base}${path}`, { ...init, redirect: 'manual', headers });
  const body = await response.text();
  const ms = performance.now() - started;
  const kept: Record<string, string> = {};
  for (const name of KEPT_HEADERS) {
    const value = response.headers.get(name);
    if (value !== null) kept[name] = value;
  }
  return { status: response.status, headers: kept, body, ms };
}

async function page(path: string): Promise<Page> {
  const response = await fetch(`${BASE_URL_A}${path}`, { headers: { 'x-api-key': API_KEY } });
  return response.ok ? ((await response.json()) as Page) : { data: [] };
}

const cursorOf = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const LAST_BY_ID = cursorOf({ before: 2_147_483_647 });
const LAST_POETS = cursorOf({ before: { poemCount: -1, nameSort: '', id: 0 } });

function withCursor(path: string, cursor: string | null | undefined): string[] {
  if (!cursor) return [];
  return [`${path}${path.includes('?') ? '&' : '?'}cursor=${cursor}`];
}

const slugsOf = (rows: readonly Record<string, unknown>[], take: number): string[] =>
  rows.slice(0, take).map((row) => String(row['slug']));

async function specialSlugs(): Promise<Target[]> {
  const sql = new SQL(serviceUrls(process.env).corpusDatabase);
  const column = async (query: string): Promise<string[]> => {
    const rows: readonly { readonly slug: string }[] = await sql.unsafe(query);
    return rows.map((row) => row.slug);
  };
  const found: Target[] = [];
  for (const slug of await column(
    'SELECT slug FROM public.poem_former_slugs ORDER BY slug LIMIT 5'
  )) {
    found.push({ path: `/v1/poems/${slug}`, group: 'poem former slug redirect' });
  }
  for (const slug of await column(
    'SELECT slug FROM public.poet_former_slugs ORDER BY slug LIMIT 5'
  )) {
    found.push({ path: `/v1/poets/${slug}`, group: 'poet former slug redirect' });
  }
  for (const slug of await column(
    'SELECT slug FROM public.poems WHERE variant_of_id IS NOT NULL AND NOT is_hidden ORDER BY id LIMIT 10'
  )) {
    found.push({ path: `/v1/poems/${slug}`, group: 'poem detail, a variant' });
  }
  for (const slug of await column(
    'SELECT p.slug FROM public.poems p WHERE EXISTS (SELECT 1 FROM public.poems r WHERE r.variant_of_id = p.id) AND NOT p.is_hidden ORDER BY p.id LIMIT 10'
  )) {
    found.push({ path: `/v1/poems/${slug}`, group: 'poem detail, has variants' });
  }
  for (const slug of await column(
    'SELECT p.slug FROM public.poems p WHERE EXISTS (SELECT 1 FROM public.related_poems r WHERE r.poem_id = p.id) AND NOT p.is_hidden ORDER BY p.id LIMIT 10'
  )) {
    found.push({ path: `/v1/poems/${slug}`, group: 'poem detail, has related poems' });
  }
  for (const slug of await column(
    'SELECT slug FROM public.poets WHERE is_hidden ORDER BY slug LIMIT 3'
  )) {
    found.push(
      { path: `/v1/poets/${slug}`, group: 'hidden poet' },
      { path: `/v1/poems?poet=${slug}`, group: 'hidden poet' },
      { path: `/v1/poems/facets?poet=${slug}`, group: 'hidden poet' }
    );
  }
  for (const slug of await column(
    'SELECT slug FROM public.poems WHERE is_hidden ORDER BY slug LIMIT 3'
  )) {
    found.push({ path: `/v1/poems/${slug}`, group: 'hidden poem' });
  }
  for (const slug of await column(
    'SELECT p.slug FROM public.poets p JOIN public.poet_stats s ON s.id = p.id ORDER BY s.poem_count DESC LIMIT 5'
  )) {
    const meters = (await page(`/v1/poems/facets?poet=${slug}`)) as unknown as {
      readonly data?: { readonly meters?: readonly { readonly slug: string }[] };
    };
    const meter = meters.data?.meters?.[0]?.slug;
    const filtered = `/v1/poems?poet=${slug}&meter=${meter}`;
    const second =
      meter === undefined ? [] : withCursor(filtered, (await page(filtered)).nextCursor);
    found.push(
      { path: `/v1/poems?poet=${slug}`, group: 'poems list: largest poets' },
      { path: `/v1/poems/facets?poet=${slug}`, group: 'poem facets: largest poets' }
    );
    if (meter !== undefined) {
      found.push(...second.map((path) => ({ path, group: 'poems list: largest poets' })), {
        path: `/v1/poems/facets?poet=${slug}&meter=${meter}`,
        group: 'poem facets: largest poets',
      });
    }
  }
  await sql.close();
  return found;
}

async function targets(): Promise<Target[]> {
  const out: Target[] = [];
  const add = (group: string, ...paths: string[]) => {
    for (const path of paths) out.push({ path, group });
  };
  add(
    'site',
    '/',
    '/healthz',
    '/llms.txt',
    '/robots.txt',
    '/.well-known/security.txt',
    '/favicon.ico'
  );
  add('site', '/v1/openapi.json', '/v1/docs', '/nope');
  add('go redirect', '/go/x', '/go/telegram', '/go/github', '/go/raaqim');
  for (const kind of TAXONOMIES) {
    const list = await page(`/v1/${kind}`);
    add('taxonomy list', `/v1/${kind}`);
    add('taxonomy detail', ...slugsOf(list.data, 100).map((slug) => `/v1/${kind}/${slug}`));
    add('taxonomy unknown', `/v1/${kind}/zzzzz`);
  }

  const poems = await page('/v1/poems');
  const secondPoems = await page(withCursor('/v1/poems', poems.nextCursor)[0] ?? '/v1/poems');
  add(
    'poems list, no filter',
    '/v1/poems',
    ...withCursor('/v1/poems', poems.nextCursor),
    ...withCursor('/v1/poems', secondPoems.nextCursor),
    ...withCursor('/v1/poems', LAST_BY_ID)
  );
  add('poems count', '/v1/poems/count');
  const slugs = await page('/v1/poems/slugs');
  add(
    'poem slugs',
    '/v1/poems/slugs',
    ...withCursor('/v1/poems/slugs', slugs.nextCursor),
    ...withCursor('/v1/poems/slugs', LAST_BY_ID)
  );
  add('poems list, bad input', '/v1/poems?cursor=0', '/v1/poems?meter=BAD', '/v1/poems?page=2');
  for (const [param, list] of POEM_FILTERS) {
    const terms = slugsOf((await page(`/v1/${list}`)).data, 3);
    for (const term of terms) {
      const path = `/v1/poems?${param}=${term}`;
      add('poems list, one value, first page', path);
      add('poems list, one value, second page', ...withCursor(path, (await page(path)).nextCursor));
      add('poems list, one value, last page', ...withCursor(path, LAST_BY_ID));
    }
    const [first, second, third] = terms;
    if (first !== undefined && second !== undefined) {
      const both = `${param}=${first}&${param}=${second}`;
      add('poems list, two values, first page', `/v1/poems?${both}`);
      add('poems list, two values, last page', ...withCursor(`/v1/poems?${both}`, LAST_BY_ID));
      if (third !== undefined)
        add('poems list, two values, first page', `/v1/poems?${both}&${param}=${third}`);
    }
    add(
      'poems list, matches nothing',
      `/v1/poems?${param}=zzzzz`,
      `/v1/poems?${param}=zzzzz&${param}=yyyyy`
    );
  }
  const meters = slugsOf((await page('/v1/meters')).data, 2);
  const themes = slugsOf((await page('/v1/themes')).data, 2);
  const rhymes = slugsOf((await page('/v1/rhymes')).data, 40);
  const rarest = rhymes.slice(-2);
  add(
    'poems list, several filters',
    `/v1/poems?meter=${meters[0]}&theme=${themes[0]}`,
    `/v1/poems?meter=${meters[0]}&meter=${meters[1]}&theme=${themes[0]}&theme=${themes[1]}`,
    `/v1/poems?meter=${meters[0]}&meter=${meters[1]}&rhyme=${rarest[0]}&rhyme=${rarest[1]}&theme=${themes[0]}&theme=${themes[1]}`,
    `/v1/poems?meter=${meters[0]}&rhyme=zzzzz`
  );

  const poets = await page('/v1/poets');
  add(
    'poets list',
    '/v1/poets',
    ...withCursor('/v1/poets', poets.nextCursor),
    ...withCursor('/v1/poets', LAST_POETS)
  );
  for (const era of slugsOf((await page('/v1/eras')).data, 20))
    add('poets list', `/v1/poets?era=${era}`);
  add('poet slugs', '/v1/poets/slugs', ...withCursor('/v1/poets/slugs', LAST_BY_ID));
  add('poet unknown', '/v1/poets/zzzz');
  for (const poet of slugsOf(poets.data, 30)) {
    add('poet detail', `/v1/poets/${poet}`);
    add('poems list, one poet', `/v1/poems?poet=${poet}`);
    add('poem facets', `/v1/poems/facets?poet=${poet}`);
  }
  add(
    'poem facets, errors',
    '/v1/poems/facets',
    '/v1/poems/facets?poet=Zzzz',
    '/v1/poems/facets?poet=abc'
  );
  for (const list of [poems, secondPoems, await page(`/v1/poems?cursor=${LAST_BY_ID}`)]) {
    add('poem detail', ...slugsOf(list.data, 30).map((slug) => `/v1/poems/${slug}`));
  }
  add('poem unknown', '/v1/poems/zzzz');
  add(
    'search',
    '/v1/search?query=%D8%AD%D8%A8',
    '/v1/search?query=&sections=poets&era=jahili',
    '/v1/search?query=&sections=poems&era=jahili'
  );
  out.push(
    { path: '/v1/poems/random', group: 'random poem', statusOnly: true },
    { path: '/v1/poems/random?option=shareText', group: 'random poem', statusOnly: true },
    ...(await specialSlugs())
  );
  const seen = new Set<string>();
  return out.filter((target) => !seen.has(target.path) && seen.add(target.path) !== undefined);
}

async function accountFlow(base: string, tag: string): Promise<Captured[]> {
  const email = `compare-${Date.now()}-${tag}@example.test`;
  const json = (method: string, path: string, body: unknown) =>
    send(base, path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const user = await json('POST', '/account/users', {
    provider: 'github',
    providerUserId: email,
    email,
    displayName: 'Compare',
    avatarUrl: null,
  });
  const userId = (JSON.parse(user.body) as { id: number }).id;
  const noKeys = await send(base, `/account/users/${userId}/api-keys`);
  const created = await json('POST', '/account/api-keys', { userId, label: 'compare' });
  const listed = await send(base, `/account/users/${userId}/api-keys`);
  const keyId = (JSON.parse(listed.body) as { apiKeys: { id: number }[] }).apiKeys[0]?.id ?? 0;
  const revoked = await send(base, `/account/api-keys/${keyId}?userId=${userId}`, {
    method: 'DELETE',
  });
  const afterRevoke = await send(base, `/account/users/${userId}/api-keys`);
  const session = await json('POST', '/account/sessions', { userId });
  const sessionId = (JSON.parse(session.body) as { id: string }).id;
  const resolved = await json('POST', '/account/sessions/resolve', { id: sessionId });
  const deleted = await json('POST', '/account/sessions/revoke', { id: sessionId });
  const gone = await json('POST', '/account/sessions/resolve', { id: sessionId });
  const deletedAll = await json('DELETE', '/account/sessions', { userId });
  const recased = await json('POST', '/account/users', {
    provider: 'github',
    providerUserId: email,
    email: email.toUpperCase(),
    displayName: null,
    avatarUrl: null,
  });
  const steps = [
    user,
    noKeys,
    created,
    listed,
    revoked,
    afterRevoke,
    session,
    resolved,
    deleted,
    gone,
    deletedAll,
    recased,
  ];
  return steps.map((step) => ({
    status: step.status,
    headers: step.headers,
    body: maskAccountBody(step.body),
  }));
}

const list = await targets();
console.log(`${list.length} endpoints, ${RUN_COUNT} timed runs each on both builds`);
const differences: Difference[] = [];
const timings: Timing[] = [];
for (const target of list) {
  const first = await send(BASE_URL_A, target.path);
  const second = await send(BASE_URL_B, target.path);
  differences.push(...diffCaptured(target.path, first, second, target.statusOnly === true));
  const a: number[] = [];
  const b: number[] = [];
  for (let run = 0; run < RUN_COUNT; run += 1) {
    if (run % 2 === 0) {
      a.push((await send(BASE_URL_A, target.path)).ms);
      b.push((await send(BASE_URL_B, target.path)).ms);
    } else {
      b.push((await send(BASE_URL_B, target.path)).ms);
      a.push((await send(BASE_URL_A, target.path)).ms);
    }
  }
  timings.push({ path: target.path, group: target.group, a, b });
}

const flowA = await accountFlow(BASE_URL_A, 'a');
const flowB = await accountFlow(BASE_URL_B, 'b');
flowA.forEach((step, index) => {
  const other = flowB[index];
  if (other !== undefined)
    differences.push(...diffCaptured(`account step ${index + 1}`, step, other, false));
});

const groups = summarize(timings);
const ratios = timings
  .map((timing) => percentile(timing.b, 50) / Math.max(percentile(timing.a, 50), 0.001))
  .sort((x, y) => x - y);
console.log(`\n${differences.length} differences`);
for (const difference of differences.slice(0, 40)) {
  console.log(
    `  ${difference.path} [${difference.field}]\n    a: ${difference.a}\n    b: ${difference.b}`
  );
}
console.log('\n| Endpoint group | URLs | A p50 ms | B p50 ms | A p95 ms | B p95 ms | B / A |');
console.log('| --- | --- | --- | --- | --- | --- | --- |');
const fixed = (value: number) => value.toFixed(1);
for (const group of groups) {
  console.log(
    `| ${group.group} | ${group.urls} | ${fixed(group.aP50)} | ${fixed(group.bP50)} | ${fixed(group.aP95)} | ${fixed(group.bP95)} | ${group.ratio.toFixed(2)} |`
  );
}
console.log(`\nmedian per-endpoint B / A: ${percentile(ratios, 50).toFixed(2)}`);
if (OUTPUT_FILE !== undefined) {
  await writeFile(
    OUTPUT_FILE,
    JSON.stringify(
      { a: BASE_URL_A, b: BASE_URL_B, runs: RUN_COUNT, differences, groups, timings },
      null,
      1
    )
  );
  console.log(`wrote ${OUTPUT_FILE}`);
}
process.exit(differences.length === 0 ? 0 : 1);
