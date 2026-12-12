import { DEFAULT_LOCALE, LOCALES, type Locale } from '@qafiyah/config';

export type TranslatedLocale = Exclude<Locale, typeof DEFAULT_LOCALE>;

function isTranslatedLocale(value: string): value is TranslatedLocale {
  return value !== DEFAULT_LOCALE && Object.hasOwn(LOCALES, value);
}

export const TRANSLATED_LOCALES: readonly TranslatedLocale[] = Object.keys(LOCALES).filter((key) =>
  isTranslatedLocale(key)
);

export function resolveLocale(param: string | undefined): TranslatedLocale | null {
  return param !== undefined && isTranslatedLocale(param) ? param : null;
}

export function knownTranslatedLocales(locales: readonly string[]): readonly TranslatedLocale[] {
  return TRANSLATED_LOCALES.filter((locale) => locales.includes(locale));
}

export function localePath(locale: TranslatedLocale, path: string): string {
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}
