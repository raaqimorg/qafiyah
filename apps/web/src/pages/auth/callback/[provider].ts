import { SESSION_MAX_AGE_SECONDS, signedInHintCookie } from '@/lib/account/signed-in-hint';
import { pathForLocale } from '@/lib/i18n/locales';
import { accountFetch } from '@/lib/server/account/client';
import {
  EXPIRED_OAUTH_COOKIE_ATTRIBUTES,
  OAUTH_LOCALE_COOKIE,
  readLocaleCookie,
  readStateCookie,
  OAUTH_STATE_COOKIE,
} from '@/lib/server/account/oauth/cookies';
import { exchangeCode } from '@/lib/server/account/oauth/exchange';
import { redirectUriFor, findProvider } from '@/lib/server/account/oauth/providers';
import { verifyState } from '@/lib/server/account/oauth/state';
import { SESSION_COOKIE, sessionCookieAttributes } from '@/lib/server/account/session';
import { CACHE_NO_STORE } from '@/lib/server/cache';
import { OAUTH_STATE_SECRET } from '@/lib/server/env';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const prerender = false;

function clearAuthCookies(headers: Headers, locale: Locale): void {
  headers.append('Set-Cookie', `${OAUTH_STATE_COOKIE}=; ${EXPIRED_OAUTH_COOKIE_ATTRIBUTES}`);
  if (locale !== DEFAULT_LOCALE)
    headers.append('Set-Cookie', `${OAUTH_LOCALE_COOKIE}=; ${EXPIRED_OAUTH_COOKIE_ATTRIBUTES}`);
}

function fail(locale: Locale, reason = '1'): Response {
  const headers = new Headers({
    Location: pathForLocale(locale, `/login?error=${reason}`),
    'Cache-Control': CACHE_NO_STORE,
  });
  clearAuthCookies(headers, locale);
  return new Response(null, { status: 302, headers });
}

export const GET: APIRoute = async ({ params, request, url }) => {
  const provider = findProvider(params['provider']);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieState = readStateCookie(request.headers.get('cookie'));
  const locale = readLocaleCookie(request.headers.get('cookie'));

  if (provider === undefined || code === null || state === null) return fail(locale);
  if (cookieState === undefined || cookieState !== state) return fail(locale);
  if (!(await verifyState(OAUTH_STATE_SECRET, state))) return fail(locale);

  const identity = await exchangeCode(provider, code, redirectUriFor(provider, url));
  if (identity === undefined) return fail(locale);

  const userResult = await accountFetch<{ readonly id: number }>('/users', {
    method: 'POST',
    body: JSON.stringify({
      provider: identity.provider,
      providerUserId: identity.providerUserId,
      email: identity.email,
      displayName: identity.displayName,
      avatarUrl: identity.avatarUrl,
    }),
  });
  if (!userResult.ok && userResult.status === 409) return fail(locale, 'taken');
  if (!userResult.ok || userResult.value === undefined) return fail(locale);

  const session = await accountFetch<{ readonly id: string }>('/sessions', {
    method: 'POST',
    body: JSON.stringify({ userId: userResult.value.id }),
  });
  if (!session.ok || session.value === undefined) return fail(locale);

  const headers = new Headers({
    Location: pathForLocale(locale, '/account'),
    'Cache-Control': CACHE_NO_STORE,
  });
  headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=${session.value.id}; ${sessionCookieAttributes(SESSION_MAX_AGE_SECONDS)}`
  );
  headers.append('Set-Cookie', signedInHintCookie(true));
  clearAuthCookies(headers, locale);
  return new Response(null, { status: 302, headers });
};
