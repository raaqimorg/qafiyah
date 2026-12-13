import { SITE_URL } from '@/lib/constants/config';
import { buildAlternates } from '@/lib/i18n/alternates';
import { localePath, type TranslatedLocale } from '@/lib/i18n/locales';

import type { SitemapEntry } from '../sitemap';

export function localeEntry(
  locale: TranslatedLocale,
  arabicPath: string,
  locales: readonly string[]
): SitemapEntry {
  return {
    loc: `${SITE_URL}${localePath(locale, arabicPath)}`,
    alternates: buildAlternates(arabicPath, locales).map((alternate) => ({
      hreflang: alternate.hreflang,
      href: `${SITE_URL}${alternate.href}`,
    })),
  };
}

export function localeSitemapPaths(
  locale: TranslatedLocale,
  poemShards: number
): readonly string[] {
  if (poemShards === 0) return [];
  return [
    `/sitemap/${locale}/pages.xml`,
    ...Array.from(
      { length: poemShards },
      (_, index) => `/sitemap/${locale}/poems/${index + 1}.xml`
    ),
    `/sitemap/${locale}/poets.xml`,
    `/sitemap/${locale}/words.xml`,
  ];
}
