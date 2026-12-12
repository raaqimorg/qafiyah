import { resolveLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { urlsetXml, type SitemapEntry } from '@/lib/server/sitemap';
import { localesWith, translationCounts } from '@/lib/server/translations/alternates';
import { translatedFeelings } from '@/lib/server/translations/feelings';
import { localeEntry } from '@/lib/server/translations/sitemap';
import { translatedTerms } from '@/lib/server/translations/terms';
import {
  feelingUrl,
  poetsUrl,
  taxonomyIndexUrl,
  taxonomyUrl,
  wordEndingUrl,
  type TaxonomySection,
} from '@/lib/urls';

import type { APIRoute } from 'astro';

const TERM_SECTIONS: readonly TaxonomySection[] = ['meters', 'rhymes', 'themes', 'collections'];

export const GET: APIRoute = async ({ params }) => {
  const locale = resolveLocale(params['locale']);
  if (locale === null) return new Response('Not found', { status: 404 });
  const [counts, feelings, ...terms] = await Promise.all([
    translationCounts(),
    translatedFeelings(locale),
    ...TERM_SECTIONS.map((section) => translatedTerms(locale, section)),
  ]);
  const own = counts.find((entry) => entry.locale === locale);
  if (own === undefined || own.counts.poems === 0)
    return new Response('Not found', { status: 404 });
  const sections = [
    { present: own.counts.poets > 0, path: poetsUrl(), kind: 'poets' },
    { present: own.counts.feelings > 0, path: feelingUrl(), kind: 'feelings' },
    { present: own.counts.words > 0, path: wordEndingUrl(), kind: 'words' },
  ] as const;
  const entries: readonly SitemapEntry[] = [
    localeEntry(locale, '/', localesWith(counts, 'poems')),
    ...sections.flatMap((section) =>
      section.present ? [localeEntry(locale, section.path, localesWith(counts, section.kind))] : []
    ),
    ...TERM_SECTIONS.flatMap((section, index) => {
      const list = terms[index] ?? [];
      return list.length === 0
        ? []
        : [
            localeEntry(locale, taxonomyIndexUrl(section), localesWith(counts, section)),
            ...list.map((term) =>
              localeEntry(locale, taxonomyUrl(section, term.slug), term.locales)
            ),
          ];
    }),
    ...feelings.map((feeling) => localeEntry(locale, feelingUrl(feeling.slug), feeling.locales)),
  ];
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
