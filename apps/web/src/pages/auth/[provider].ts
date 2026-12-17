import { findTranslatedLocale } from '@/lib/i18n/locales';
import {
  EXPIRED_OAUTH_COOKIE_ATTRIBUTES,
  OAUTH_LOCALE_COOKIE,
  OAUTH_STATE_COOKIE,
  stateCookieAttributes,
} from '@/lib/server/account/oauth/cookies';
import {
  authorizeUrl,
  getOAuthClientId,
  isProviderConfigured,
  redirectUriFor,
  findProvider,
} from '@/lib/server/account/oauth/providers';
import { mintState } from '@/lib/server/account/oauth/state';
import { CACHE_NO_STORE } from '@/lib/server/cache';
import { SESSION_STATE_SECRET } from '@/lib/server/env';

import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = async ({ params, url }) => {
  const provider = findProvider(params['provider']);
  if (provider === undefined || !isProviderConfigured(provider)) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': CACHE_NO_STORE } });
  }

  const nonce = crypto.randomUUID();
  const state = await mintState(SESSION_STATE_SECRET, nonce);
  const target = authorizeUrl(
    provider,
    state,
    redirectUriFor(provider, url),
    getOAuthClientId(provider)
  );

  const headers = new Headers({ Location: target, 'Cache-Control': CACHE_NO_STORE });
  headers.append('Set-Cookie', `${OAUTH_STATE_COOKIE}=${state}; ${stateCookieAttributes()}`);
  const locale = findTranslatedLocale(url.searchParams.get('locale') ?? undefined);
  headers.append(
    'Set-Cookie',
    locale === null
      ? `${OAUTH_LOCALE_COOKIE}=; ${EXPIRED_OAUTH_COOKIE_ATTRIBUTES}`
      : `${OAUTH_LOCALE_COOKIE}=${locale}; ${stateCookieAttributes()}`
  );
  return new Response(null, { status: 302, headers });
};
