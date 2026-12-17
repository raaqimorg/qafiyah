import { signedInHintCookie } from '@/lib/account/signed-in-hint';
import { findTranslatedLocale, pathForLocale } from '@/lib/i18n/locales';
import { accountFetch } from '@/lib/server/account/client';
import { clearNewApiKeyCookies } from '@/lib/server/account/new-api-key-cookie';
import { readSessionId, findUserBySession, SESSION_COOKIE } from '@/lib/server/account/session';
import { CACHE_NO_STORE } from '@/lib/server/cache';
import { DEFAULT_LOCALE } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const cookieHeader = request.headers.get('cookie');
  const form = await request.formData().catch(() => null);
  const sessionId = readSessionId(cookieHeader);
  const user = form?.get('scope') === 'all' ? await findUserBySession(cookieHeader) : undefined;
  if (user !== undefined) {
    await accountFetch('/sessions', {
      method: 'DELETE',
      body: JSON.stringify({ userId: user.id }),
    });
  } else if (sessionId !== undefined) {
    await accountFetch('/sessions/revoke', {
      method: 'POST',
      body: JSON.stringify({ id: sessionId }),
    });
  }
  const field = form?.get('locale');
  const locale =
    findTranslatedLocale(typeof field === 'string' ? field : undefined) ?? DEFAULT_LOCALE;
  const headers = new Headers({
    Location: pathForLocale(locale, '/'),
    'Cache-Control': CACHE_NO_STORE,
  });
  headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  );
  headers.append('Set-Cookie', signedInHintCookie(false));
  for (const cookie of clearNewApiKeyCookies()) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
};
