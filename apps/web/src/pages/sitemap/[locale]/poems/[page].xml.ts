import { findTranslatedLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { findPoemSlugPage } from '@/lib/server/poems';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { localeSitemapUrl } from '@/lib/server/sitemap/locale-urls';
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
  const slugPage = await findPoemSlugPage(page);
  if (slugPage === null || slugPage.slugs.length === 0)
    return new Response('Not found', { status: 404 });
  const urls = slugPage.slugs.map((slug) => localeSitemapUrl(locale, poemUrl(slug), locales));
  return new Response(urlsetXml(urls), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
