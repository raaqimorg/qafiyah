import { resolveLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { nthSlugPage, parsePageParam, urlsetXml } from '@/lib/server/sitemap';
import { publishedLocales } from '@/lib/server/translations/alternates';
import { translatedPoemSlugs } from '@/lib/server/translations/poems';
import { localeEntry } from '@/lib/server/translations/sitemap';
import { poemUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const locale = resolveLocale(params['locale']);
  const page = parsePageParam(params['page']);
  if (locale === null || page === null) return new Response('Not found', { status: 404 });
  const locales = await publishedLocales();
  if (!locales.includes(locale)) return new Response('Not found', { status: 404 });
  const shard = await nthSlugPage(async (cursor) => {
    const result = await translatedPoemSlugs(locale, cursor);
    return result === null ? null : { slugs: result.data, next: result.next };
  }, page);
  if (shard === null || shard.slugs.length === 0) return new Response('Not found', { status: 404 });
  const entries = shard.slugs.map((slug) => localeEntry(locale, poemUrl(slug), locales));
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
