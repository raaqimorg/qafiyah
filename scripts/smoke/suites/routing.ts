import { expectJsonObject } from '../checks';
import { headerAbsent, headerIncludes } from '../checks/headers';
import { isStatus } from '../checks/status';
import { FIXTURE_POET } from '../fixtures';
import { ALL_SURFACES, GATEWAY_SURFACES } from '../surfaces';
import { API, WEB } from '../target';

import type { Probe } from '../types';

export const routingProbes: readonly Probe[] = [
  { url: `${WEB}/`, note: 'home', expect: 'ok', surfaces: ALL_SURFACES },
  { url: `${WEB}/about`, note: 'about page', expect: 'ok', surfaces: ALL_SURFACES },
  { url: `${WEB}/developers`, note: 'developers page', expect: 'ok', surfaces: ALL_SURFACES },
  { url: `${WEB}/login`, note: 'login page', expect: 'ok', surfaces: ALL_SURFACES },
  { url: `${WEB}/sponsorship`, note: 'sponsorship page', expect: 'ok', surfaces: ALL_SURFACES },
  {
    url: `${WEB}/does-not-exist`,
    note: 'unknown path maps to 404',
    expect: 'not-found',
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/ar/poems/${FIXTURE_POET.poems[0]}`,
    note: 'Arabic has no locale prefix',
    expect: 'not-found',
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/xx/poems/${FIXTURE_POET.poems[0]}`,
    note: 'unknown locale maps to 404',
    expect: 'not-found',
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/en/poems/zzzzz`,
    note: 'a poem slug that cannot exist in a translated locale maps to 404',
    expect: 'not-found',
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/locales`,
    note: 'published locales',
    expect: 'ok',
    check: expectJsonObject,
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/500`,
    note: 'server error page',
    checks: [isStatus(500)],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${API}/v1`,
    note: 'api root redirects to the docs',
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: ALL_SURFACES,
  },
  { url: `${API}/v1/docs`, note: 'api reference HTML', expect: 'ok', surfaces: ALL_SURFACES },
  {
    url: `${API}/v1/docs/scalar-api-reference-1.68.0.js`,
    note: 'the script the api reference loads, outside the rate limit',
    checks: [
      isStatus(200),
      headerIncludes('content-type', 'javascript'),
      headerAbsent('x-ratelimit-remaining'),
    ],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/go/x`,
    note: 'go link redirects',
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/poems/random`,
    note: 'random poem redirects',
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: ALL_SURFACES,
  },
];
