import { findTranslatedLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { listPoetSlugs } from '@/lib/server/poets';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { localeSitemapUrl } from '@/lib/server/sitemap/locale-urls';
import { collectPagedSlugs } from '@/lib/server/sitemap/slug-pages';
import { urlsetXml } from '@/lib/server/sitemap/xml';
import { poetAvatarUrl, poetUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const locale = findTranslatedLocale(params['locale']);
  if (locale === null) return new Response('Not found', { status: 404 });
  const locales = await listPublishedLocales();
  if (!locales.includes(locale)) return new Response('Not found', { status: 404 });
  const poets = await collectPagedSlugs(listPoetSlugs);
  if (poets.length === 0) return new Response('Not found', { status: 404 });
  const urls = poets.map((poet) => ({
    ...localeSitemapUrl(locale, poetUrl(poet.slug), locales),
    ...(poet.hasAvatar ? { imageLoc: poetAvatarUrl(poet.slug) } : {}),
  }));
  return new Response(urlsetXml(urls), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
