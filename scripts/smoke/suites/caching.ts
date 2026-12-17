import { headerIncludes, headerPresent } from '../checks/headers';
import { isNoStore, isStatus } from '../checks/status';
import { FIXTURE_POET } from '../fixtures';
import { ALL_SURFACES, GATEWAY_SURFACES } from '../surfaces';
import { API, WEB } from '../target';

import type { Probe } from '../types';

export const cachingProbes: readonly Probe[] = [
  {
    url: `${WEB}/`,
    note: 'homepage html is publicly cacheable',
    expect: 'ok',
    checks: [headerIncludes('Cache-Control', 'public')],
    surfaces: GATEWAY_SURFACES,
  },
  {
    url: `${API}/v1/poems`,
    note: 'api json carries an etag and is cacheable only by the caller',
    expect: 'ok',
    checks: [headerPresent('ETag'), headerIncludes('Cache-Control', 'private')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/login`,
    note: 'login is no-store',
    expect: 'ok',
    checks: [isNoStore],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/account`,
    note: 'account redirect is no-store',
    redirect: 'manual',
    checks: [isStatus(302), isNoStore],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/meters/altawil?cursor=a&cursor=b`,
    note: 'a repeated cursor redirects to the canonical page URL',
    redirect: 'manual',
    checks: [isStatus(301), headerIncludes('Location', '/meters/altawil?cursor=a')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/meters/altawil?page=2`,
    note: 'an old page number redirects to the first page',
    redirect: 'manual',
    checks: [isStatus(301), headerIncludes('Location', '/meters/altawil')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/poets/${FIXTURE_POET.slug}?utm_source=smoke`,
    note: 'an unknown parameter on a poet page redirects to the canonical URL',
    redirect: 'manual',
    checks: [isStatus(301), headerIncludes('Location', `/poets/${FIXTURE_POET.slug}`)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/`,
    note: 'stack responses carry a cache status',
    expect: 'ok',
    checks: [headerPresent('x-cache-status')],
    surfaces: GATEWAY_SURFACES,
  },
];
