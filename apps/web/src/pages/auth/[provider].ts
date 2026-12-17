import { findTranslatedLocale } from '@/lib/i18n/locales';
import { CACHE_NONE } from '@/lib/server/cache';
import { clientIdFor, providerConfigured, SESSION_STATE_SECRET } from '@/lib/server/env';
import { authorizeUrl, resolveProvider } from '@/lib/server/oauth/providers';
import {
  EXPIRED_COOKIE_ATTRIBUTES,
  LOCALE_COOKIE,
  redirectUriFor,
  STATE_COOKIE,
  stateCookieAttributes,
} from '@/lib/server/oauth/redirect';
import { mintState } from '@/lib/server/oauth/state';

import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = async ({ params, url }) => {
  const provider = resolveProvider(params['provider']);
  if (provider === undefined || !providerConfigured(provider)) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': CACHE_NONE } });
  }

  const nonce = crypto.randomUUID();
  const state = await mintState(SESSION_STATE_SECRET, nonce);
  const target = authorizeUrl(
    provider,
    state,
    redirectUriFor(provider, url),
    clientIdFor(provider)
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
