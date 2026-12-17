import { findTranslatedLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { getPoetSlugsPage } from '@/lib/server/poets';
import { publishedLocales } from '@/lib/server/published-locales';
import { localeEntry } from '@/lib/server/sitemap/locale-urls';
import { collectPagedSlugs } from '@/lib/server/sitemap/slug-pages';
import { urlsetXml } from '@/lib/server/sitemap/xml';
import { poetAvatarUrl, poetUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const locale = findTranslatedLocale(params['locale']);
  if (locale === null) return new Response('Not found', { status: 404 });
  const locales = await publishedLocales();
  if (!locales.includes(locale)) return new Response('Not found', { status: 404 });
  const poets = await collectPagedSlugs(getPoetSlugsPage);
  if (poets.length === 0) return new Response('Not found', { status: 404 });
  const entries = poets.map((poet) => ({
    ...localeEntry(locale, poetUrl(poet.slug), locales),
    ...(poet.hasAvatar ? { imageLoc: poetAvatarUrl(poet.slug) } : {}),
  }));
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
