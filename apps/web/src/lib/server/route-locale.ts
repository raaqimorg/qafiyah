import { isTranslatablePath, localeRoute, findTranslatedLocale } from '@/lib/i18n/locales';

import { CACHE_NO_STORE } from './cache';
import { findPublishedLocales } from './published-locales';

import type { MiddlewareHandler } from 'astro';

export const routeLocale: MiddlewareHandler = async (context, next) => {
  const { pathname, search } = context.url;
  const route = localeRoute(pathname);
  if (route === null && !isTranslatablePath(pathname)) return await next();
  const locales = await findPublishedLocales();
  if (route === null) {
    const prefix = findTranslatedLocale(pathname.split('/')[1]);
    if (prefix !== null && locales?.includes(prefix) === true) context.locals.locale = prefix;
    const response = await next();
    if (locales !== null) return response;
    const noStoreResponse = new Response(response.body, response);
    noStoreResponse.headers.set('Cache-Control', CACHE_NO_STORE);
    return noStoreResponse;
  }
  if (locales === null) {
    return new Response('Service Unavailable', {
      status: 503,
      headers: { 'Cache-Control': CACHE_NO_STORE, 'Retry-After': '60' },
    });
  }
  if (!locales.includes(route.locale)) return await next();
  context.locals.locale = route.locale;
  return await next(`${route.path}${search}`);
};
