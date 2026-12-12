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
  counts: { readonly poems: number; readonly poets: number; readonly words: number },
  poemsPerShard: number
): readonly string[] {
  if (counts.poems === 0) return [];
  const shards = Math.ceil(counts.poems / poemsPerShard);
  return [
    `/sitemap/${locale}/pages.xml`,
    ...Array.from({ length: shards }, (_, index) => `/sitemap/${locale}/poems/${index + 1}.xml`),
    ...(counts.poets > 0 ? [`/sitemap/${locale}/poets.xml`] : []),
    ...(counts.words > 0 ? [`/sitemap/${locale}/words.xml`] : []),
  ];
}
