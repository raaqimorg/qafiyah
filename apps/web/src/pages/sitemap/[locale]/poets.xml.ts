import { resolveLocale } from '@/lib/i18n/locales';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { urlsetXml } from '@/lib/server/sitemap';
import { translatedPoetSlugs } from '@/lib/server/translations/poets';
import { localeEntry } from '@/lib/server/translations/sitemap';
import { poetUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const locale = resolveLocale(params['locale']);
  if (locale === null) return new Response('Not found', { status: 404 });
  const slugs = await translatedPoetSlugs(locale);
  if (slugs.length === 0) return new Response('Not found', { status: 404 });
  const entries = slugs.map((entry) => localeEntry(locale, poetUrl(entry.slug), entry.locales));
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
