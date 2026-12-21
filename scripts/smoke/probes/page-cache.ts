import { API_KEY_HEADER } from '@qafiyah/config';

import { FIXTURE_POET } from '../fixtures';
import { API, API_KEY, MCP, WEB } from '../target';

import type { LimitBurst } from '../types';

export type CachedPageProbe = { readonly note: string; readonly url: string };

export const strayQueryPages: readonly CachedPageProbe[] = [
  {
    note: 'a poem page with a stray query string is served from the cached page',
    url: `${WEB}/poems/${FIXTURE_POET.poems[0]}`,
  },
];

export const caseSplitQueryPages: readonly CachedPageProbe[] = [
  {
    note: 'the homepage keeps q and Q apart, so one search cannot be stored as another',
    url: `${WEB}/`,
  },
];

export const strayQueryRedirects: readonly CachedPageProbe[] = [
  {
    note: 'a stray query string on the word endings list never stores its 301 as the bare page',
    url: `${WEB}/words`,
  },
  {
    note: 'a stray query string on the homepage is sent to the URL without it',
    url: `${WEB}/`,
  },
];

export const repeatedSearches: readonly CachedPageProbe[] = [
  {
    note: 'a repeated website search is answered from the nginx cache',
    url: `${WEB}/api/v1/search?query=${encodeURIComponent('قفا نبك')}&sections=poems`,
  },
];

export const limitBursts: readonly LimitBurst[] = [
  {
    note: 'rapid poet searches from one visitor are limited with Retry-After, never 5xx',
    url: `${WEB}/poets?q=${encodeURIComponent('حب')}`,
    count: 45,
    verifiedBot: false,
    expect: 'limited',
  },
  {
    note: 'rapid page views from one visitor are limited with Retry-After, never 5xx',
    url: `${WEB}/poems/${FIXTURE_POET.poems[0]}`,
    count: 100,
    verifiedBot: false,
    expect: 'limited',
  },
  {
    note: 'a verified crawler reads pages at full speed',
    url: `${WEB}/poems/${FIXTURE_POET.poems[0]}`,
    count: 100,
    verifiedBot: true,
    expect: 'unlimited',
  },
  {
    note: 'more than ten open connections from one client to the api host are limited with Retry-After',
    url: `${API}/v1/search?query=${encodeURIComponent('حب')}&sections=poems`,
    host: 'api',
    headers: API_KEY === undefined ? {} : { [API_KEY_HEADER]: API_KEY },
    count: 60,
    verifiedBot: false,
    expect: 'limited',
  },
  {
    note: 'rapid MCP calls from one client are limited with Retry-After, never 5xx',
    url: `${MCP}/mcp`,
    host: 'mcp',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    count: 100,
    verifiedBot: false,
    expect: 'limited',
  },
];
