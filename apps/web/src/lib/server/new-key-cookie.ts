import { TRANSLATED_LOCALES } from '@/lib/i18n/locales';
import { pathForLocale } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

export const NEW_KEY_COOKIE = 'qaf_new_key';
const NEW_KEY_MAX_AGE_SECONDS = 120;

export function setNewKeyCookie(value: string, userId: number, locale: Locale): string {
  return `${NEW_KEY_COOKIE}=${encodeURIComponent(`${userId}:${value}`)}; Path=${pathForLocale(locale, '/account')}; HttpOnly; Secure; SameSite=Lax; Max-Age=${NEW_KEY_MAX_AGE_SECONDS}`;
}

export function clearNewKeyCookie(locale: Locale): string {
  return `${NEW_KEY_COOKIE}=; Path=${pathForLocale(locale, '/account')}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function clearNewKeyCookies(): string[] {
  const locales: readonly Locale[] = [DEFAULT_LOCALE, ...TRANSLATED_LOCALES];
  return locales.map((locale) => clearNewKeyCookie(locale));
}

export function readNewKeyCookie(cookieHeader: string | null, userId: number): string | undefined {
  if (cookieHeader === null || cookieHeader === '') return undefined;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === NEW_KEY_COOKIE) {
      const raw = rest.join('=');
      if (raw === '') return undefined;
      let decoded: string;
      try {
        decoded = decodeURIComponent(raw);
      } catch {
        return undefined;
      }
      const [owner, ...key] = decoded.split(':');
      return owner === String(userId) && key.length > 0 ? key.join(':') : undefined;
    }
  }
  return undefined;
}
