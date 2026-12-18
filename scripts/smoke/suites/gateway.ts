import { PRODUCTION_SITE_URL } from '@qafiyah/config';

import { headerIncludes } from '../checks/headers';
import { isNoStore, isStatus } from '../checks/status';
import { FIXTURE_POET } from '../fixtures';
import { API, WEB } from '../target';

import type { Probe } from '../types';

const STACK_ONLY = ['stack'] as const;

export const gatewayProbes: readonly Probe[] = [
  {
    url: `${WEB}/poets?smoke=www`,
    note: 'the www host redirects to the apex with the same path and query',
    host: 'www',
    redirect: 'manual',
    checks: [isStatus(301), headerIncludes('Location', `${PRODUCTION_SITE_URL}/poets?smoke=www`)],
    surfaces: STACK_ONLY,
  },
  {
    url: `${WEB}/_astro/smoke-missing.js`,
    note: 'a missing build asset is a 404 after the earlier-assets fallback',
    expect: 'not-found',
    surfaces: STACK_ONLY,
  },
  {
    url: `${WEB}/favicon.ico`,
    note: 'an image is cached for a day',
    expect: 'ok',
    checks: [headerIncludes('Cache-Control', 'max-age=86400')],
    surfaces: STACK_ONLY,
  },
  {
    url: `${WEB}/open-graph.png`,
    note: 'the open graph image is cached for a day',
    expect: 'ok',
    checks: [
      headerIncludes('Cache-Control', 'max-age=86400'),
      headerIncludes('content-type', 'png'),
    ],
    surfaces: STACK_ONLY,
  },
  {
    url: `${WEB}/manifest.json`,
    note: 'a static JSON file is cached for five minutes',
    expect: 'ok',
    checks: [headerIncludes('Cache-Control', 'max-age=300')],
    surfaces: STACK_ONLY,
  },
  {
    url: `${WEB}/api/consent`,
    note: 'the consent route passes the gateway uncached',
    expect: 'ok',
    checks: [isNoStore],
    surfaces: STACK_ONLY,
  },
  {
    url: `${WEB}/en/poets?q=${encodeURIComponent('عنترة')}`,
    note: 'the English poets search passes its own gateway rule',
    expect: 'ok',
    surfaces: STACK_ONLY,
    locale: 'en',
  },
  {
    url: `${WEB}/en/account`,
    note: 'the English account passes its own gateway rule uncached',
    redirect: 'manual',
    checks: [isStatus(302), isNoStore],
    surfaces: STACK_ONLY,
    locale: 'en',
  },
  {
    url: `${WEB}/en/poems/random`,
    note: 'the English random poem passes its own gateway rule',
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: STACK_ONLY,
    locale: 'en',
  },
  {
    url: `${API}/v1/poems/${FIXTURE_POET.poems[0]}`,
    note: 'the api host refuses a body past 1 MB',
    host: 'api',
    method: 'POST',
    body: 'a'.repeat(1_100_000),
    checks: [isStatus(413)],
    surfaces: STACK_ONLY,
  },
];
