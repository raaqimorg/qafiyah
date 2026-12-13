import { SITE_URL } from '@/lib/constants/config';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { getPoemCount } from '@/lib/server/poems';
import { shardCount, sitemapIndexXml } from '@/lib/server/sitemap';
import { publishedLocales } from '@/lib/server/translations/alternates';
import { localeSitemapPaths } from '@/lib/server/translations/sitemap';
import { SITEMAP_POEMS_PER_SHARD } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async () => {
  const [poemCount, locales] = await Promise.all([getPoemCount(), publishedLocales()]);
  const poemShards = shardCount(poemCount, SITEMAP_POEMS_PER_SHARD);
  const localePaths = locales.flatMap((locale) => localeSitemapPaths(locale, poemShards));
  const paths = [
    '/sitemap/root.xml',
    ...Array.from({ length: poemShards }, (_, i) => `/sitemap/poems/${i + 1}.xml`),
    '/sitemap/poets.xml',
    '/sitemap/taxonomies.xml',
    '/sitemap/words.xml',
    ...localePaths,
  ];
  return new Response(sitemapIndexXml(SITE_URL, paths), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
