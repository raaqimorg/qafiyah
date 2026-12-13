import { DEFAULT_LOCALE, LOCALES, type Locale } from '@qafiyah/config';

import { knownTranslatedLocales, localePath } from './locales';

export type Alternate = { readonly hreflang: string; readonly href: string };

const X_DEFAULT = 'x-default';

export type OtherLanguage = { readonly locale: Locale; readonly href: string };

function isLocale(value: string): value is Locale {
  return Object.hasOwn(LOCALES, value);
}

export function otherLanguages(
  alternates: readonly Alternate[],
  current: Locale
): readonly OtherLanguage[] {
  return alternates.flatMap(({ hreflang, href }) =>
    isLocale(hreflang) && hreflang !== current ? [{ locale: hreflang, href }] : []
  );
}

export function buildAlternates(
  arabicPath: string,
  locales: readonly string[]
): readonly Alternate[] {
  const translated = knownTranslatedLocales(locales);
  if (translated.length === 0) return [];
  return [
    { hreflang: LOCALES[DEFAULT_LOCALE].htmlLang, href: arabicPath },
    ...translated.map((locale) => ({
      hreflang: LOCALES[locale].htmlLang,
      href: localePath(locale, arabicPath),
    })),
    { hreflang: X_DEFAULT, href: arabicPath },
  ];
}
