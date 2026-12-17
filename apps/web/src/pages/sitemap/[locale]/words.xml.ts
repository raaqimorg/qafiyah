import { findTranslatedLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { localeSitemapUrl } from '@/lib/server/sitemap/locale-urls';
import { urlsetXml } from '@/lib/server/sitemap/xml';
import { listWordEndings } from '@/lib/server/word-endings';
import { wordEndingUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const locale = findTranslatedLocale(params['locale']);
  if (locale === null) return new Response('Not found', { status: 404 });
  const locales = await listPublishedLocales();
  if (!locales.includes(locale)) return new Response('Not found', { status: 404 });
  const endings = await listWordEndings();
  if (endings.length === 0) return new Response('Not found', { status: 404 });
  const urls = endings.map((ending) =>
    localeSitemapUrl(locale, wordEndingUrl(ending.slug), locales)
  );
  return new Response(urlsetXml(urls), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
