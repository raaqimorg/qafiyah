import { findTranslatedLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { findPoemSlugPage } from '@/lib/server/poems';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { localeEntry } from '@/lib/server/sitemap/locale-urls';
import { parsePageParam } from '@/lib/server/sitemap/slug-pages';
import { urlsetXml } from '@/lib/server/sitemap/xml';
import { poemUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const locale = findTranslatedLocale(params['locale']);
  const page = parsePageParam(params['page']);
  if (locale === null || page === null) return new Response('Not found', { status: 404 });
  const locales = await listPublishedLocales();
  if (!locales.includes(locale)) return new Response('Not found', { status: 404 });
  const shard = await findPoemSlugPage(page);
  if (shard === null || shard.slugs.length === 0) return new Response('Not found', { status: 404 });
  const entries = shard.slugs.map((slug) => localeEntry(locale, poemUrl(slug), locales));
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
