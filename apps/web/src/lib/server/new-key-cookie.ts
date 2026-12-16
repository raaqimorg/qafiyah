import { localized } from '@/lib/i18n/page';

import type { Locale } from '@qafiyah/config';

export const NEW_KEY_COOKIE = 'qaf_new_key';
const NEW_KEY_MAX_AGE_SECONDS = 120;

export function setNewKeyCookie(value: string, locale: Locale): string {
  return `${NEW_KEY_COOKIE}=${encodeURIComponent(value)}; Path=${localized(locale, '/account')}; HttpOnly; Secure; SameSite=Lax; Max-Age=${NEW_KEY_MAX_AGE_SECONDS}`;
}

export function clearNewKeyCookie(locale: Locale): string {
  return `${NEW_KEY_COOKIE}=; Path=${localized(locale, '/account')}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function readNewKeyCookie(cookieHeader: string | null): string | undefined {
  if (cookieHeader === null || cookieHeader === '') return undefined;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === NEW_KEY_COOKIE) {
      const raw = rest.join('=');
      if (raw === '') return undefined;
      try {
        return decodeURIComponent(raw);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
