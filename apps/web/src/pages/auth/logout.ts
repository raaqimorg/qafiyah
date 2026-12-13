import { resolveLocale } from '@/lib/i18n/locales';
import { localized } from '@/lib/i18n/page';
import { accountFetch } from '@/lib/server/account-client';
import { CACHE_NONE } from '@/lib/server/cache';
import { readSessionId, SESSION_COOKIE } from '@/lib/server/session';
import { viewerHintCookie } from '@/lib/viewer-hint';
import { DEFAULT_LOCALE } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const id = readSessionId(request.headers.get('cookie'));
  if (id !== undefined) {
    await accountFetch(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
  const form = await request.formData().catch(() => null);
  const field = form?.get('locale');
  const locale = resolveLocale(typeof field === 'string' ? field : undefined) ?? DEFAULT_LOCALE;
  const headers = new Headers({ Location: localized(locale, '/'), 'Cache-Control': CACHE_NONE });
  headers.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  );
  headers.append('Set-Cookie', viewerHintCookie(false));
  return new Response(null, { status: 302, headers });
};
