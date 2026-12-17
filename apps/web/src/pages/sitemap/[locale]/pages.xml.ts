import { BROWSABLE_TAXONOMIES } from '@/lib/browsable-taxonomies';
import { findTranslatedLocale } from '@/lib/i18n/locales';
import { listTaxonomyTerms } from '@/lib/seo/taxonomy-pages';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { listFeelings } from '@/lib/server/feelings';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { localeSitemapUrl } from '@/lib/server/sitemap/locale-urls';
import { urlsetXml, type SitemapUrl } from '@/lib/server/sitemap/xml';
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
    ...BROWSABLE_TAXONOMIES.map((taxonomy) => listTaxonomyTerms(taxonomy, locale)),
  ]);
  const url = (path: string): SitemapUrl => localeSitemapUrl(locale, path, locales);
  const urls: readonly SitemapUrl[] = [
    url('/'),
    url('/about'),
    url('/developers'),
    url('/privacy'),
    url('/terms'),
    url(poetsUrl()),
    url(feelingsUrl()),
    url(wordEndingsUrl()),
    ...BROWSABLE_TAXONOMIES.flatMap((taxonomy, index) => [
      url(taxonomyIndexUrl(taxonomy)),
      ...(terms[index] ?? []).map((term) => url(taxonomyUrl(taxonomy, term.slug))),
    ]),
    ...feelings.map((feeling) => url(feelingUrl(feeling.slug))),
  ];
  return new Response(urlsetXml(urls), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
