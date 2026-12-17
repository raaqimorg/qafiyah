import { SITE_URL } from '@/env';
import { CACHE_SITEMAP } from '@/lib/server/cache';
import { findPoemSlugPage } from '@/lib/server/poems';
import { parsePageParam } from '@/lib/server/sitemap/slug-pages';
import { urlsetXml } from '@/lib/server/sitemap/xml';
import { poemUrl } from '@/lib/urls';

import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ params }) => {
  const page = parsePageParam(params['page']);
  if (page === null) return new Response('Not found', { status: 404 });
  const slugPage = await findPoemSlugPage(page);
  if (slugPage === null || slugPage.slugs.length === 0) {
    return new Response('Not found', { status: 404 });
  }
  const locs = slugPage.slugs.map((slug) => `${SITE_URL}${poemUrl(slug)}`);
  return new Response(urlsetXml(locs), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': CACHE_SITEMAP },
  });
};
