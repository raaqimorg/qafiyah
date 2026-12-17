import { SITE_URL } from '@/env';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { urlsetXml, type SitemapEntry } from '@/lib/server/sitemap/xml';
import { listWordEndingSlugs } from '@/lib/server/word-endings';
import { wordEndingsUrl, wordEndingUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async () => {
  const slugs = await listWordEndingSlugs();
  const entries: readonly SitemapEntry[] =
    slugs.length === 0
      ? []
      : [
          { loc: `${SITE_URL}${wordEndingsUrl()}` },
          ...slugs.map((slug) => ({ loc: `${SITE_URL}${wordEndingUrl(slug)}` })),
        ];
  return new Response(urlsetXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
