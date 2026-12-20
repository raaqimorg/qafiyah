import { Result } from 'effect';

import { headerAbsent, headerIncludes } from '../checks/headers';
import { isStatus } from '../checks/status';
import { GATEWAY_SURFACES } from '../surfaces';
import { WEB } from '../target';

import type { Check, Probe } from '../types';

const setsNoCookie: Check = {
  name: 'sets no cookie',
  run: (_body, res) =>
    res.headers.get('set-cookie') === null
      ? Result.succeed(undefined)
      : Result.fail('the response sets a cookie'),
};

export const inputSafetyProbes: readonly Probe[] = [
  {
    url: `${WEB}/eras/jahili%20`,
    note: 'a term slug with a trailing space is 404, not a redirect',
    redirect: 'manual',
    expect: 'not-found',
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/${'a'.repeat(256)}`,
    note: 'a path segment past NAME_MAX is 414',
    checks: [isStatus(414)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/%2e%2e/%2e%2e/%2e%2e/etc/passwd`,
    note: 'encoded traversal is refused',
    pathAsIs: true,
    expect: 400,
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}//poets`,
    note: 'a leading double slash is refused',
    pathAsIs: true,
    expect: 400,
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/en//poets`,
    note: 'a double slash after the locale is refused',
    checks: [isStatus(400)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/poets/%5Cexample.test`,
    note: 'an encoded backslash in the path is refused',
    checks: [isStatus(400)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/poets%2Fx`,
    note: 'an encoded slash in the path is refused',
    checks: [isStatus(400)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/%2561ccount`,
    note: 'a path encoded twice is refused, so it cannot reach a page past its nginx limits',
    checks: [isStatus(400)],
    surfaces: GATEWAY_SURFACES,
  },
  ...['%3Fera=jahili', '%23x', '%09', '%0a', '%0d', '%00'].map((suffix): Probe => ({
    url: `${WEB}/en/poets${suffix}`,
    note: `an encoded ${suffix.slice(0, 3)} in the path is refused, so it cannot alias a page`,
    pathAsIs: true,
    expect: 400,
    surfaces: GATEWAY_SURFACES,
  })),
  {
    url: `${WEB}/eras/jahili?cursor=${'!'.repeat(1000)}`,
    note: 'a cursor that no page gave out is 404 before any redirect, not a 502',
    redirect: 'manual',
    checks: [isStatus(404), headerIncludes('cache-control', 'no-store')],
  },
  {
    url: `${WEB}/poets?q=x&era=${encodeURIComponent('ب'.repeat(900))}`,
    note: 'a filter value that is not a slug is 404 before any redirect, not a 502',
    redirect: 'manual',
    checks: [isStatus(404)],
  },
  {
    url: `${WEB}/_astro/zzzz-missing.js`,
    note: 'a missing build file is answered by nginx, not rendered by the website',
    checks: [isStatus(404), headerAbsent('x-cache-status')],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/poets?q=%0d%0aSet-Cookie:x`,
    note: 'crlf in query redirects to the canonical page and splits no header',
    redirect: 'manual',
    checks: [isStatus(301), setsNoCookie],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${WEB}/poets?q=%00`,
    note: 'an embedded nul redirects to the canonical page',
    redirect: 'manual',
    checks: [isStatus(301)],
    surfaces: GATEWAY_SURFACES,
  },
];
