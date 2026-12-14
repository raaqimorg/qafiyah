import { resolveLocale } from '@/lib/i18n/locales';
import { loadTaxonomyIndex } from '@/lib/seo/taxonomy-pages';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { allFeelings } from '@/lib/server/feelings';
import { localeEntry } from '@/lib/server/locale-sitemap';
import { publishedLocales } from '@/lib/server/published-locales';
import { urlsetXml, type SitemapEntry } from '@/lib/server/sitemap';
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
  const locales = await publishedLocales();
  if (!locales.includes(locale)) return new Response('Not found', { status: 404 });
  const [feelings, ...terms] = await Promise.all([
    allFeelings(),
    ...TERM_SECTIONS.map((section) => loadTaxonomyIndex(section, locale)),
  ]);
  const entry = (path: string): SitemapEntry => localeEntry(locale, path, locales);
  const entries: readonly SitemapEntry[] = [
    entry('/'),
    entry('/about'),
    entry('/developers'),
    entry('/privacy'),
    entry('/terms'),
    entry(poetsUrl()),
    entry(feelingUrl()),
    entry(wordEndingUrl()),
    ...TERM_SECTIONS.flatMap((section, index) => [
      entry(taxonomyIndexUrl(section)),
      ...(terms[index] ?? []).map((term) => entry(taxonomyUrl(section, term.slug))),
    ]),
    ...feelings.map((feeling) => entry(feelingUrl(feeling.slug))),
  ];
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
