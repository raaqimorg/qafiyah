import { findTranslatedLocale } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

export const STATE_COOKIE = 'qaf_oauth_state';
export const LOCALE_COOKIE = 'qaf_oauth_locale';
const STATE_MAX_AGE_SECONDS = 600;

export const EXPIRED_COOKIE_ATTRIBUTES = 'Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0';

export function stateCookieAttributes(): string {
  return `Path=/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=${STATE_MAX_AGE_SECONDS}`;
}

function readCookie(cookieHeader: string | null, cookie: string): string | undefined {
  if (cookieHeader === null || cookieHeader === '') return undefined;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === cookie) return rest.join('=') || undefined;
  }
  return undefined;
}

export function readStateCookie(cookieHeader: string | null): string | undefined {
  return readCookie(cookieHeader, STATE_COOKIE);
}

export function readLocaleCookie(cookieHeader: string | null): Locale {
  return findTranslatedLocale(readCookie(cookieHeader, LOCALE_COOKIE)) ?? DEFAULT_LOCALE;
}
