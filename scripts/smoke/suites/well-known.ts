import { containsText, expiresBetween, notContainsText } from '../checks/body';
import { headerIncludes } from '../checks/headers';
import { ALL_SURFACES } from '../surfaces';
import { API, MCP, WEB } from '../target';

import type { Probe } from '../types';

const SECURITY_TXT_EXPIRES = expiresBetween(Date.now(), 30, 366);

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
    note: 'web security.txt has no placeholder and expires within a year, not within a month',
    host: 'web',
    expect: 'ok',
    checks: [notContainsText('{EMAIL}'), SECURITY_TXT_EXPIRES],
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
    note: 'api security.txt has no placeholder and expires within a year, not within a month',
    host: 'api',
    expect: 'ok',
    checks: [notContainsText('{EMAIL}'), SECURITY_TXT_EXPIRES],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${MCP}/robots.txt`,
    note: 'mcp robots.txt lets crawlers read llms.txt, with no placeholder',
    host: 'mcp',
    anonymousClient: true,
    expect: 'ok',
    checks: [
      containsText('Allow: /llms.txt'),
      notContainsText('{'),
      headerIncludes('content-type', 'text/plain'),
    ],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${MCP}/llms.txt`,
    note: 'mcp llms.txt names the MCP address, with no placeholder',
    host: 'mcp',
    anonymousClient: true,
    expect: 'ok',
    checks: [
      containsText('/mcp'),
      notContainsText('{'),
      headerIncludes('content-type', 'text/plain'),
    ],
    surfaces: ALL_SURFACES,
  },
];
