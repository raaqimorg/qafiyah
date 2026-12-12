import { SITE_URL } from '@/lib/constants/config';
import { resolveLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { getPoemCount } from '@/lib/server/poems';
import { shardCount, sitemapIndexXml } from '@/lib/server/sitemap';
import { translationCounts } from '@/lib/server/translations/alternates';
import { localeSitemapPaths } from '@/lib/server/translations/sitemap';
import { SITEMAP_POEMS_PER_SHARD } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async () => {
  const [poemCount, counts] = await Promise.all([getPoemCount(), translationCounts()]);
  const poemShards = shardCount(poemCount, SITEMAP_POEMS_PER_SHARD);
  const localePaths = counts.flatMap((entry) => {
    const locale = resolveLocale(entry.locale);
    return locale === null ? [] : localeSitemapPaths(locale, entry.counts, SITEMAP_POEMS_PER_SHARD);
  });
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
