import { CACHE_NO_STORE } from '@/lib/server/cache';

import type { APIRoute } from 'astro';

export const GET: APIRoute = () =>
  new Response('ok\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': CACHE_NO_STORE },
  });
