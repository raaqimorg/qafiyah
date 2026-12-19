import { Result } from 'effect';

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
