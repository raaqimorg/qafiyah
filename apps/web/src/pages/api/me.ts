import { currentUserResponse } from '@/lib/server/account/current-user-response';
import { lookUpSession } from '@/lib/server/account/session';
import { CACHE_NO_STORE } from '@/lib/server/cache';

import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const lookup = await lookUpSession(request.headers.get('cookie'));
  if (lookup.kind === 'unavailable') {
    return new Response(null, { status: 503, headers: { 'Cache-Control': CACHE_NO_STORE } });
  }
  return currentUserResponse(lookup.kind === 'signed-in' ? lookup.user : undefined);
};
