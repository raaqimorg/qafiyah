import { notContainsText } from '../checks/body';
import { ALL_SURFACES } from '../surfaces';
import { API, WEB } from '../target';

import type { Probe } from '../types';

export const wellKnownProbes: readonly Probe[] = [
  {
    url: `${WEB}/robots.txt`,
    note: 'web robots.txt has no placeholder',
    host: 'web',
    expect: 'ok',
    checks: [notContainsText('{SITE}')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/llms.txt`,
    note: 'web llms.txt has no placeholder',
    host: 'web',
    expect: 'ok',
    checks: [notContainsText('{SITE}')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/.well-known/security.txt`,
    note: 'web security.txt has no placeholder',
    host: 'web',
    expect: 'ok',
    checks: [notContainsText('{EMAIL}')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/robots.txt`,
    note: 'api robots.txt has no placeholder',
    host: 'api',
    expect: 'ok',
    checks: [notContainsText('{API}')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/llms.txt`,
    note: 'api llms.txt has no placeholder',
    host: 'api',
    expect: 'ok',
    checks: [notContainsText('{API_V1_URL}')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/.well-known/security.txt`,
    note: 'api security.txt has no placeholder',
    host: 'api',
    expect: 'ok',
    checks: [notContainsText('{EMAIL}')],
    surfaces: ALL_SURFACES,
  },
];
