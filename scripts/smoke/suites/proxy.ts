import { Result } from 'effect';

import { expectJsonObject, expectOnlyEra } from '../checks/body';
import { headerIncludes } from '../checks/headers';
import { isNoStore, isStatus } from '../checks/status';
import { FIXTURE_POET } from '../fixtures';
import { ALL_SURFACES } from '../surfaces';
import { WEB } from '../target';

import type { Check, Probe } from '../types';

const isPoemSlug: Check = {
  name: '4-letter poem slug',
  run: (body) =>
    /^[a-zA-Z]{4}$/.test(body.trim())
      ? Result.succeed(undefined)
      : Result.fail(`body "${body}" is not a slug`),
};

export const proxyProbes: readonly Probe[] = [
  {
    url: `${WEB}/api/v1/search?query=%D8%AD%D8%A8`,
    note: 'proxy search passthrough, publicly cacheable',
    expect: 'ok',
    checks: [expectJsonObject, headerIncludes('Cache-Control', 'public')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/api/v1/search?query=&sections=poets&era=jahili&exact=false`,
    note: 'proxy era-only search in the form the search island sends',
    expect: 'ok',
    checks: [expectJsonObject, expectOnlyEra('poets', 'jahili')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/api/v1/poems/random`,
    note: 'proxy random poem passthrough, never cached',
    expect: 'ok',
    checks: [isPoemSlug, isNoStore],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/api/v1/poems?poet=${FIXTURE_POET.slug}`,
    note: "proxy one poet's poem list, as the poet page sends it",
    expect: 'ok',
    checks: [expectJsonObject],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/api/v1/poems?meter=altawil&meter=alkamil`,
    note: 'proxy poem list naming no poet is 404',
    checks: [isNoStore, isStatus(404)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/api/v1/poems/slugs`,
    note: 'blocked proxy path is 404',
    checks: [isNoStore, isStatus(404)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/api/v1/Search?query=x`,
    note: 'uppercased proxy path is blocked',
    checks: [isStatus(404)],
    surfaces: ALL_SURFACES,
  },
];
