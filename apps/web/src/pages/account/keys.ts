import { resolveLocale } from '@/lib/i18n/locales';
import { localized } from '@/lib/i18n/page';
import { accountFetch } from '@/lib/server/account-client';
import { CACHE_NONE } from '@/lib/server/cache';
import { setNewKeyCookie } from '@/lib/server/new-key-cookie';
import { resolveViewer } from '@/lib/server/session';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const prerender = false;

function back(locale: Locale, query = '', setCookie?: string): Response {
  const headers = new Headers({
    Location: localized(locale, `/account${query}`),
    'Cache-Control': CACHE_NONE,
  });
  if (setCookie !== undefined) headers.set('Set-Cookie', setCookie);
  return new Response(null, { status: 302, headers });
}

export const POST: APIRoute = async ({ request }) => {
  const viewer = await resolveViewer(request.headers.get('cookie'));
  if (viewer === undefined) {
    return new Response(null, {
      status: 302,
      headers: { Location: '/login', 'Cache-Control': CACHE_NONE },
    });
  }

  const form = await request.formData().catch(() => null);
  const field = form?.get('locale');
  const locale = resolveLocale(typeof field === 'string' ? field : undefined) ?? DEFAULT_LOCALE;
  if (form === null) return back(locale, '?error=1');
  const action = form.get('action');

  if (action === 'create') {
    const created = await accountFetch<{ readonly value: string }>('/keys', {
      method: 'POST',
      body: JSON.stringify({ user_id: viewer.id, label: null }),
    });
    if (!created.ok || created.value === undefined) return back(locale, '?error=1');
    return back(locale, '', setNewKeyCookie(created.value.value, viewer.id, locale));
  }

  if (action === 'revoke') {
    const rawId = form.get('key_id');
    if (typeof rawId !== 'string' || rawId === '') return back(locale, '?error=1');
    const keyId = Number(rawId);
    if (!Number.isInteger(keyId) || keyId <= 0) return back(locale, '?error=1');
    const revoked = await accountFetch('/keys/revoke', {
      method: 'POST',
      body: JSON.stringify({ user_id: viewer.id, key_id: keyId }),
    });
    if (!revoked.ok && revoked.status !== 404) return back(locale, '?error=1');
    return back(locale);
  }

  return back(locale, '?error=1');
};
