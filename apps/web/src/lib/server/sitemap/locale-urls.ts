import { SITE_URL } from '@/env';
import { buildAlternates } from '@/lib/i18n/alternates';
import { localePath, type TranslatedLocale } from '@/lib/i18n/locales';

import type { SitemapUrl } from './xml';

export function localeSitemapUrl(
  locale: TranslatedLocale,
  arabicPath: string,
  locales: readonly string[]
): SitemapUrl {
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
  poemSlugPageCount: number
): readonly string[] {
  if (poemSlugPageCount === 0) return [];
  return [
    `/sitemap/${locale}/pages.xml`,
    ...Array.from(
      { length: poemSlugPageCount },
      (_, index) => `/sitemap/${locale}/poems/${index + 1}.xml`
    ),
    `/sitemap/${locale}/poets.xml`,
    `/sitemap/${locale}/words.xml`,
  ];
}
