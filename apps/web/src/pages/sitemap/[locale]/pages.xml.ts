import { BROWSABLE_TAXONOMIES } from '@/lib/browsable-taxonomies';
import { findTranslatedLocale } from '@/lib/i18n/locales';
import { listTaxonomyTerms } from '@/lib/seo/taxonomy-pages';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { listFeelings } from '@/lib/server/feelings';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { localeEntry } from '@/lib/server/sitemap/locale-urls';
import { urlsetXml, type SitemapEntry } from '@/lib/server/sitemap/xml';
import {
  feelingsUrl,
  feelingUrl,
  poetsUrl,
  taxonomyIndexUrl,
  taxonomyUrl,
  wordEndingsUrl,
} from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const locale = findTranslatedLocale(params['locale']);
  if (locale === null) return new Response('Not found', { status: 404 });
  const locales = await listPublishedLocales();
  if (!locales.includes(locale)) return new Response('Not found', { status: 404 });
  const [feelings, ...terms] = await Promise.all([
    listFeelings(),
    ...BROWSABLE_TAXONOMIES.map((section) => listTaxonomyTerms(section, locale)),
  ]);
  const entry = (path: string): SitemapEntry => localeEntry(locale, path, locales);
  const entries: readonly SitemapEntry[] = [
    entry('/'),
    entry('/about'),
    entry('/developers'),
    entry('/privacy'),
    entry('/terms'),
    entry(poetsUrl()),
    entry(feelingsUrl()),
    entry(wordEndingsUrl()),
    ...BROWSABLE_TAXONOMIES.flatMap((section, index) => [
      entry(taxonomyIndexUrl(section)),
      ...(terms[index] ?? []).map((term) => entry(taxonomyUrl(section, term.slug))),
    ]),
    ...feelings.map((feeling) => entry(feelingUrl(feeling.slug))),
  ];
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
