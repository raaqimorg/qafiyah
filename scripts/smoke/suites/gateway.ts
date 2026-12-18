import { Result } from 'effect';

import { PRODUCTION_SITE_URL } from '@qafiyah/config';

import { containsText } from '../checks/body';
import { headerIncludes, redirectsToPath } from '../checks/headers';
import { isNoStore, isStatus } from '../checks/status';
import { FIXTURE_POET } from '../fixtures';
import { GATEWAY_SURFACES } from '../surfaces';
import { API, WEB } from '../target';

import type { Probe } from '../types';

const STACK_ONLY = ['stack'] as const;

const ALLOWS_READS = headerIncludes('Allow', 'GET, HEAD, OPTIONS');

const trailingSlash = (path: string, target: string, locale?: 'en'): Probe => ({
  url: `${WEB}${path}`,
  note: `${path} redirects to ${target}, the one URL of the page`,
  redirect: 'manual',
  checks: [isStatus(301), redirectsToPath(target)],
  surfaces: GATEWAY_SURFACES,
  ...(locale === undefined ? {} : { locale }),
});

export const gatewayProbes: readonly Probe[] = [
  trailingSlash('/about/', '/about'),
  trailingSlash(`/poems/${FIXTURE_POET.poems[0]}/`, `/poems/${FIXTURE_POET.poems[0]}`),
  trailingSlash('/about/?smoke=1', '/about?smoke=1'),
  trailingSlash('/en/', '/en', 'en'),
  trailingSlash('/en/about/', '/en/about', 'en'),
  {
    url: `${WEB}/about`,
    note: 'OPTIONS on a page answers 204 and names the methods a page takes',
    method: 'OPTIONS',
    checks: [isStatus(204), ALLOWS_READS],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/about`,
    note: 'a POST to a page is 405 with the methods a page takes',
    method: 'POST',
    checks: [isStatus(405), ALLOWS_READS],
    surfaces: STACK_ONLY,
  },
  {
    url: `${WEB}/poets`,
    note: 'a DELETE to the poets search is 405 with the methods a page takes',
    method: 'DELETE',
    checks: [isStatus(405), ALLOWS_READS],
    surfaces: STACK_ONLY,
  },
  {
    url: `${WEB}/en/poets`,
    note: 'a PUT to the English poets search is 405 with the methods a page takes',
    method: 'PUT',
    checks: [isStatus(405), ALLOWS_READS],
    surfaces: STACK_ONLY,
    locale: 'en',
  },
  {
    url: `${WEB}/about`,
    note: 'a page answers GET with no Allow header',
    expect: 'ok',
    checks: [
      {
        name: 'no Allow header',
        run: (_body, res) =>
          res.headers.get('allow') === null
            ? Result.succeed(undefined)
            : Result.fail(`Allow is "${res.headers.get('allow')}"`),
      },
    ],
    surfaces: GATEWAY_SURFACES,
  },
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
    url: `${WEB}/ads.txt`,
    note: 'ads.txt names the AdSense account',
    expect: 'ok',
    checks: [
      headerIncludes('content-type', 'text/plain'),
      containsText('google.com, pub-3428023189340273, DIRECT, f08c47fec0942fa0'),
    ],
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
