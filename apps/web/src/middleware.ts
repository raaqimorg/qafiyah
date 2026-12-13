import { hostname } from 'node:os';

import { handleRequest } from '@sentry/astro';
import { sequence } from 'astro/middleware';

import { localeRoute } from './lib/i18n/locales';
import { requestDurationRecorder } from './lib/observability/request-metrics';
import { claimTiming, timeRequest } from './lib/observability/request-timing';
import { stripCachedTraceTags } from './lib/observability/strip-cached-trace-tags';
import { OTLP_METRICS_ENDPOINT } from './lib/server/env';
import { publishedLocales } from './lib/server/published-locales';

import type { MiddlewareHandler } from 'astro';

const record = requestDurationRecorder(OTLP_METRICS_ENDPOINT, hostname());

const timeRequests: MiddlewareHandler = (context, next) =>
  record === undefined || !claimTiming(context.locals)
    ? next()
    : timeRequest(record, { method: context.request.method, route: context.routePattern }, next);

const routeLocale: MiddlewareHandler = async (context, next) => {
  const route = localeRoute(context.url.pathname);
  if (route === null || !(await publishedLocales()).includes(route.locale)) return await next();
  context.locals.locale = route.locale;
  return await next(`${route.path}${context.url.search}`);
};

export const onRequest = sequence(routeLocale, stripCachedTraceTags, handleRequest(), timeRequests);
