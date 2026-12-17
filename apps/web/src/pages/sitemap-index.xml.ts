import { SITE_URL } from '@/env';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { countPoems } from '@/lib/server/poems';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { localeSitemapPaths } from '@/lib/server/sitemap/locale-urls';
import { countPages } from '@/lib/server/sitemap/slug-pages';
import { sitemapIndexXml } from '@/lib/server/sitemap/xml';
import { POEM_SLUGS_PER_PAGE } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async () => {
  const [poemCount, locales] = await Promise.all([countPoems(), listPublishedLocales()]);
  const poemSlugPageCount = countPages(poemCount, POEM_SLUGS_PER_PAGE);
  const localePaths = locales.flatMap((locale) => localeSitemapPaths(locale, poemSlugPageCount));
  const paths = [
    '/sitemap/root.xml',
    ...Array.from({ length: poemSlugPageCount }, (_, i) => `/sitemap/poems/${i + 1}.xml`),
    '/sitemap/poets.xml',
    '/sitemap/taxonomies.xml',
    '/sitemap/words.xml',
    ...localePaths,
  ];
  return new Response(sitemapIndexXml(SITE_URL, paths), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
