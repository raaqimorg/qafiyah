import { findTranslatedLocale, pathForLocale } from '@/lib/i18n/locales';
import { accountFetch } from '@/lib/server/account/client';
import { setNewApiKeyCookie } from '@/lib/server/account/new-api-key-cookie';
import { findUserBySession } from '@/lib/server/account/session';
import { CACHE_NO_STORE } from '@/lib/server/cache';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import type { NewApiKey } from '@/lib/server/account/types';
import type { APIRoute } from 'astro';

export const prerender = false;

function back(locale: Locale, query = '', setCookie?: string): Response {
  const headers = new Headers({
    Location: pathForLocale(locale, `/account${query}`),
    'Cache-Control': CACHE_NO_STORE,
  });
  if (setCookie !== undefined) headers.set('Set-Cookie', setCookie);
  return new Response(null, { status: 302, headers });
}

export const POST: APIRoute = async ({ request }) => {
  const user = await findUserBySession(request.headers.get('cookie'));
  if (user === undefined) {
    return new Response(null, {
      status: 302,
      headers: { Location: '/login', 'Cache-Control': CACHE_NO_STORE },
    });
  }

  const form = await request.formData().catch(() => null);
  const field = form?.get('locale');
  const locale =
    findTranslatedLocale(typeof field === 'string' ? field : undefined) ?? DEFAULT_LOCALE;
  if (form === null) return back(locale, '?error=1');
  const action = form.get('action');

  if (action === 'create') {
    const newApiKeyResult = await accountFetch<NewApiKey>('/api-keys', {
      method: 'POST',
      body: JSON.stringify({ userId: user.id, label: null }),
    });
    if (!newApiKeyResult.ok || newApiKeyResult.value === undefined) return back(locale, '?error=1');
    return back(locale, '', setNewApiKeyCookie(newApiKeyResult.value.value, user.id, locale));
  }

  if (action === 'revoke') {
    const rawApiKeyId = form.get('apiKeyId');
    if (typeof rawApiKeyId !== 'string' || rawApiKeyId === '') return back(locale, '?error=1');
    const apiKeyId = Number(rawApiKeyId);
    if (!Number.isInteger(apiKeyId) || apiKeyId <= 0) return back(locale, '?error=1');
    const revoked = await accountFetch(`/api-keys/${apiKeyId}?userId=${user.id}`, {
      method: 'DELETE',
    });
    if (!revoked.ok && revoked.status !== 404) return back(locale, '?error=1');
    return back(locale);
  }

  return back(locale, '?error=1');
};
