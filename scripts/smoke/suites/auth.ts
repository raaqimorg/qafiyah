import { PRODUCTION_SITE_URL } from '@qafiyah/config';

import { containsText } from '../checks/body';
import { headerIncludes } from '../checks/headers';
import { isNoStore, isStatus } from '../checks/status';
import { ALL_SURFACES } from '../surfaces';
import { WEB } from '../target';

import type { Probe } from '../types';

const FORM_CONTENT_TYPE = 'application/x-www-form-urlencoded';

export const authProbes: readonly Probe[] = [
  {
    url: `${WEB}/login`,
    note: 'login is 200 and uncacheable',
    expect: 'ok',
    checks: [isNoStore],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/account`,
    note: 'account redirects to login',
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/api/me`,
    note: 'anonymous me is 204',
    checks: [isStatus(204), isNoStore],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/auth/google`,
    note: 'google 404 when unconfigured, 302 when configured',
    redirect: 'manual',
    expect: [302, 404],
    surfaces: ['stack'],
  },
  {
    url: `${WEB}/auth/callback/google`,
    note: 'callback without state redirects',
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/auth/logout`,
    note: 'logout from another site is rejected',
    method: 'POST',
    headers: { Origin: 'https://example.com', 'Content-Type': FORM_CONTENT_TYPE },
    checks: [isStatus(403)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/auth/logout`,
    note: 'logout from the site itself is accepted',
    method: 'POST',
    headers: { Origin: new URL(WEB).origin, 'Content-Type': FORM_CONTENT_TYPE },
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: ['dev', 'prod'],
  },
  {
    url: `${WEB}/auth/logout`,
    note: 'logout from the site itself is accepted through the gateway',
    method: 'POST',
    headers: { Origin: PRODUCTION_SITE_URL, 'Content-Type': FORM_CONTENT_TYPE },
    redirect: 'manual',
    checks: [isStatus(302)],
    surfaces: ['stack'],
  },
  {
    url: `${WEB}/auth/nope`,
    note: 'an unknown sign-in provider is 404',
    redirect: 'manual',
    expect: 'not-found',
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/account/api-keys`,
    note: 'creating an API key with no session redirects to login',
    method: 'POST',
    headers: { Origin: new URL(WEB).origin, 'Content-Type': FORM_CONTENT_TYPE },
    body: 'action=create',
    redirect: 'manual',
    checks: [isStatus(302), headerIncludes('Location', '/login'), isNoStore],
    surfaces: ['dev', 'prod'],
  },
  {
    url: `${WEB}/account/api-keys`,
    note: 'creating an API key with no session redirects to login through the gateway',
    method: 'POST',
    headers: { Origin: PRODUCTION_SITE_URL, 'Content-Type': FORM_CONTENT_TYPE },
    body: 'action=create',
    redirect: 'manual',
    checks: [isStatus(302), headerIncludes('Location', '/login'), isNoStore],
    surfaces: ['stack'],
  },
  {
    url: `${WEB}/account/api-keys`,
    note: 'creating an API key from another site is rejected',
    method: 'POST',
    headers: { Origin: 'https://example.com', 'Content-Type': FORM_CONTENT_TYPE },
    body: 'action=create',
    checks: [isStatus(403)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${WEB}/api/consent`,
    note: 'consent is not required with no country',
    expect: 'ok',
    checks: [containsText('"required":false'), isNoStore],
    surfaces: ['dev', 'stack'],
  },
  {
    url: `${WEB}/api/consent`,
    note: 'consent is required for a country in the consent regions',
    headers: { 'cf-ipcountry': 'DE' },
    expect: 'ok',
    checks: [containsText('"required":true'), isNoStore],
    surfaces: ['dev', 'stack'],
  },
  {
    url: `${WEB}/api/consent`,
    note: 'consent answers a required flag for the country Cloudflare reports',
    expect: 'ok',
    checks: [containsText('"required":'), isNoStore],
    surfaces: ['prod'],
  },
  {
    url: `${WEB}/api/consent`,
    note: 'consent is not required for a country outside the consent regions',
    headers: { 'cf-ipcountry': 'SA' },
    expect: 'ok',
    checks: [containsText('"required":false'), isNoStore],
    surfaces: ['dev', 'stack'],
  },
];
