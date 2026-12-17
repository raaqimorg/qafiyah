import { FIXTURE_POET } from '../fixtures';
import { WEB } from '../target';

import type { RequestBurst } from '../types';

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

export const searchBursts: readonly RequestBurst[] = [
  {
    note: 'rapid poet searches from one visitor are limited with Retry-After, never 5xx',
    url: `${WEB}/poets?q=${encodeURIComponent('حب')}`,
    count: 45,
  },
];
