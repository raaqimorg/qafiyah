import { CACHE_HTML } from './cache';

import type { MiddlewareHandler } from 'astro';

const PERMANENT_REDIRECT = 301;

export const cachePermanentRedirects = (async (_context, next) => {
  const response = await next();
  if (response.status !== PERMANENT_REDIRECT || response.headers.has('cache-control')) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', CACHE_HTML);
  return new Response(null, { status: response.status, statusText: response.statusText, headers });
}) satisfies MiddlewareHandler;
