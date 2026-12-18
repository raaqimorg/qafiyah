import { SEARCH_POEMS_PER_PAGE } from '@qafiyah/config';

import { offsetCursor, PHRASE_AR, QUERY_AR, searchUrl } from '../checks';
import { ALL_SURFACES } from '../surfaces';
import { OPENAPI_SPEC, POEMS_LIST, SEARCH, WEB } from '../target';

import type { SurfaceName } from '../surfaces';
import type { Probe } from '../types';

export const httpShapeProbes: readonly Probe[] = [
  {
    url: searchUrl({ query: QUERY_AR }),
    method: 'POST',
    expect: 405,
    note: 'POST to a GET search route',
    expectOn: { prod: 403 },
  },
  { url: SEARCH, method: 'OPTIONS', expect: 204, note: 'OPTIONS (CORS preflight)' },
  {
    url: SEARCH,
    method: 'DELETE',
    expect: 405,
    note: 'DELETE on read-only endpoint',
    expectOn: { prod: 403 },
  },
  {
    url: SEARCH,
    method: 'PUT',
    expect: 405,
    note: 'PUT on read-only endpoint',
    expectOn: { prod: 403 },
  },
  {
    url: SEARCH,
    method: 'PATCH',
    expect: 405,
    note: 'PATCH on read-only endpoint',
    expectOn: { prod: 403 },
  },
  { url: `${WEB}/`, method: 'HEAD', expect: 200, note: 'HEAD on homepage' },
  {
    url: `${WEB}/`,
    method: 'OPTIONS',
    expect: 204,
    expectOn: { stack: 200, prod: 200 },
    note: 'OPTIONS on web root',
  },
  { url: `${SEARCH}/`, expect: 404, note: 'trailing slash on endpoint' },
  {
    url: `${WEB}/`,
    headers: { Range: 'bytes=0-127' },
    expect: 200,
    note: 'Range request (200 or 206)',
  },
  {
    url: `${WEB}/`,
    headers: { Range: 'bytes=99999999999-' },
    expect: 200,
    note: 'unsatisfiable Range (200 or 416, never 5xx)',
  },
  {
    url: `${WEB}/`,
    headers: { 'If-None-Match': '"smoke-nonexistent"' },
    expect: 200,
    note: 'non-matching If-None-Match',
  },
  {
    url: searchUrl({ query: QUERY_AR }),
    headers: { 'X-Forwarded-For': '203.0.113.7, 198.51.100.9' },
    expect: 200,
    note: 'spoofed X-Forwarded-For chain',
  },
  {
    url: searchUrl({ query: QUERY_AR }),
    headers: { 'X-Forwarded-Host': 'evil.example.com' },
    expect: 200,
    note: 'spoofed X-Forwarded-Host',
  },
  {
    url: searchUrl({ query: QUERY_AR }),
    headers: { Accept: 'application/xml' },
    expect: 200,
    note: 'unsatisfiable Accept (content negotiation)',
  },
  {
    url: searchUrl({ query: QUERY_AR }),
    headers: { 'Accept-Encoding': 'identity;q=0, *;q=0' },
    expect: 200,
    note: 'Accept-Encoding rejecting every encoding',
  },
  {
    url: searchUrl({ query: QUERY_AR, extra: { padding: 'a'.repeat(20_000) } }),
    expect: 400,
    devOnly: true,
    note: '~20KB unknown param (URI length / 414 handling)',
  },
];

export type Differential = {
  readonly note: string;
  readonly a: string;
  readonly b: string;
  readonly because: string;
};

export const differentials: readonly Differential[] = [
  {
    note: 'poems first page vs the next one (paging is wired)',
    a: searchUrl({ query: QUERY_AR, sections: ['poems'] }),
    b: searchUrl({
      query: QUERY_AR,
      sections: ['poems'],
      poemsCursor: offsetCursor(SEARCH_POEMS_PER_PAGE),
    }),
    because:
      'identical bytes mean poemsCursor is parsed, validated, then dropped before the search',
  },
  {
    note: 'unfiltered vs era-filtered poems (the era filter filters)',
    a: searchUrl({ query: QUERY_AR, sections: ['poems'] }),
    b: searchUrl({ query: QUERY_AR, sections: ['poems'], era: ['abbasi'] }),
    because: 'identical bytes mean era never reached the search query',
  },
  {
    note: 'exact=true vs exact=false on a phrase (the exact param is wired)',
    a: searchUrl({ query: PHRASE_AR, sections: ['poems'], exact: 'true' }),
    b: searchUrl({ query: PHRASE_AR, sections: ['poems'], exact: 'false' }),
    because: 'identical bytes mean exact is parsed then dropped before the search',
  },
];

export type Conditional = {
  readonly note: string;
  readonly url: string;
  readonly surfaces: readonly SurfaceName[];
};

export const conditionals: readonly Conditional[] = [
  { note: 'openapi honors If-None-Match → 304', url: OPENAPI_SPEC, surfaces: ALL_SURFACES },
  { note: 'the poems list honors If-None-Match → 304', url: POEMS_LIST, surfaces: ALL_SURFACES },
];
