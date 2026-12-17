import { findTranslatedLocale } from '@/lib/i18n/locales';
import {
  EXPIRED_COOKIE_ATTRIBUTES,
  LOCALE_COOKIE,
  STATE_COOKIE,
  stateCookieAttributes,
} from '@/lib/server/account/oauth/cookies';
import {
  authorizeUrl,
  getOAuthClientId,
  isProviderConfigured,
  redirectUriFor,
  resolveProvider,
} from '@/lib/server/account/oauth/providers';
import { mintState } from '@/lib/server/account/oauth/state';
import { CACHE_NONE } from '@/lib/server/cache';
import { SESSION_STATE_SECRET } from '@/lib/server/env';

import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = async ({ params, url }) => {
  const provider = resolveProvider(params['provider']);
  if (provider === undefined || !isProviderConfigured(provider)) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': CACHE_NONE } });
  }

  const nonce = crypto.randomUUID();
  const state = await mintState(SESSION_STATE_SECRET, nonce);
  const target = authorizeUrl(
    provider,
    state,
    redirectUriFor(provider, url),
    getOAuthClientId(provider)
  );

  const headers = new Headers({ Location: target, 'Cache-Control': CACHE_NONE });
  headers.append('Set-Cookie', `${STATE_COOKIE}=${state}; ${stateCookieAttributes()}`);
  const locale = findTranslatedLocale(url.searchParams.get('locale') ?? undefined);
  headers.append(
    'Set-Cookie',
    locale === null
      ? `${LOCALE_COOKIE}=; ${EXPIRED_COOKIE_ATTRIBUTES}`
      : `${LOCALE_COOKIE}=${locale}; ${stateCookieAttributes()}`
  );
  return new Response(null, { status: 302, headers });
};
