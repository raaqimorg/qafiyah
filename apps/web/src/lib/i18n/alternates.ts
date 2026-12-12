import { DEFAULT_LOCALE, LOCALES } from '@qafiyah/config';

import { knownTranslatedLocales, localePath } from './locales';

export type Alternate = { readonly hreflang: string; readonly href: string };

const X_DEFAULT = 'x-default';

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
