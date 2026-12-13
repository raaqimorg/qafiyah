import { resolveLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { urlsetXml } from '@/lib/server/sitemap';
import { publishedLocales } from '@/lib/server/translations/alternates';
import { localeEntry } from '@/lib/server/translations/sitemap';
import { oneLetterEndings } from '@/lib/server/word-endings';
import { wordEndingUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const locale = resolveLocale(params['locale']);
  if (locale === null) return new Response('Not found', { status: 404 });
  const locales = await publishedLocales();
  if (!locales.includes(locale)) return new Response('Not found', { status: 404 });
  const endings = await oneLetterEndings();
  if (endings.length === 0) return new Response('Not found', { status: 404 });
  const entries = endings.map((ending) => localeEntry(locale, wordEndingUrl(ending.slug), locales));
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
