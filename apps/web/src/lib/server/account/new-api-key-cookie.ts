import { TRANSLATED_LOCALES, pathForLocale } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

export const NEW_API_KEY_COOKIE = 'qafiyah_new_api_key';
const NEW_API_KEY_MAX_AGE_SECONDS = 120;

export function setNewApiKeyCookie(value: string, userId: number, locale: Locale): string {
  return `${NEW_API_KEY_COOKIE}=${encodeURIComponent(`${userId}:${value}`)}; Path=${pathForLocale(locale, '/account')}; HttpOnly; Secure; SameSite=Lax; Max-Age=${NEW_API_KEY_MAX_AGE_SECONDS}`;
}

export function clearNewApiKeyCookie(locale: Locale): string {
  return `${NEW_API_KEY_COOKIE}=; Path=${pathForLocale(locale, '/account')}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function clearNewApiKeyCookies(): string[] {
  const locales: readonly Locale[] = [DEFAULT_LOCALE, ...TRANSLATED_LOCALES];
  return locales.map((locale) => clearNewApiKeyCookie(locale));
}

export function readNewApiKeyCookie(
  cookieHeader: string | null,
  userId: number
): string | undefined {
  if (cookieHeader === null || cookieHeader === '') return undefined;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === NEW_API_KEY_COOKIE) {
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
