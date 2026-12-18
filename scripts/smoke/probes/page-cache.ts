import { FIXTURE_POET } from '../fixtures';
import { MCP, WEB } from '../target';

import type { LimitBurst } from '../types';

export type CachedPageProbe = { readonly note: string; readonly url: string };

export const strayQueryPages: readonly CachedPageProbe[] = [
  {
    note: 'a poem page with a stray query string is served from the cached page',
    url: `${WEB}/poems/${FIXTURE_POET.poems[0]}`,
  },
  {
    note: 'the homepage with a search query string is served from the cached page',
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
