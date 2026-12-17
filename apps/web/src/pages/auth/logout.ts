import { viewerHintCookie } from '@/lib/account/signed-in-hint';
import { findTranslatedLocale } from '@/lib/i18n/locales';
import { pathForLocale } from '@/lib/i18n/locales';
import { accountFetch } from '@/lib/server/account-client';
import { CACHE_NONE } from '@/lib/server/cache';
import { clearNewKeyCookies } from '@/lib/server/new-key-cookie';
import { readSessionId, resolveViewer, SESSION_COOKIE } from '@/lib/server/session';
import { DEFAULT_LOCALE } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const cookieHeader = request.headers.get('cookie');
  const form = await request.formData().catch(() => null);
  const id = readSessionId(cookieHeader);
  const viewer = form?.get('scope') === 'all' ? await resolveViewer(cookieHeader) : undefined;
  if (viewer !== undefined) {
    await accountFetch('/sessions', {
      method: 'DELETE',
      body: JSON.stringify({ userId: viewer.id }),
    });
  } else if (id !== undefined) {
    await accountFetch('/sessions/revoke', { method: 'POST', body: JSON.stringify({ id }) });
  }
  const field = form?.get('locale');
  const locale =
    findTranslatedLocale(typeof field === 'string' ? field : undefined) ?? DEFAULT_LOCALE;
  const headers = new Headers({
    Location: pathForLocale(locale, '/'),
    'Cache-Control': CACHE_NONE,
  });
  headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  );
  headers.append('Set-Cookie', viewerHintCookie(false));
  for (const cookie of clearNewKeyCookies()) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
};
