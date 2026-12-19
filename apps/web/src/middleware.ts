import { hostname } from 'node:os';

import { handleRequest } from '@sentry/astro';
import { sequence } from 'astro/middleware';

import { requestDurationRecorder } from './lib/observability/request-metrics';
import { claimRequestTiming, timeRequest } from './lib/observability/request-timing';
import { stripCachedTraceTags } from './lib/observability/strip-cached-trace-tags';
import { cachePermanentRedirects } from './lib/server/cache-permanent-redirects';
import { OTEL_EXPORTER_OTLP_METRICS_ENDPOINT } from './lib/server/env';
import { keepRequestId } from './lib/server/request-id';
import { routeLocale } from './lib/server/route-locale';

import type { MiddlewareHandler } from 'astro';

const recordRequestDuration = requestDurationRecorder(
  OTEL_EXPORTER_OTLP_METRICS_ENDPOINT,
  hostname()
);

const timeRequests: MiddlewareHandler = (context, next) =>
  recordRequestDuration === undefined || !claimRequestTiming(context.locals)
    ? next()
    : timeRequest(
        recordRequestDuration,
        { method: context.request.method, route: context.routePattern },
        next
      );

export const onRequest = sequence(
  keepRequestId,
  routeLocale,
  cachePermanentRedirects,
  stripCachedTraceTags,
  handleRequest(),
  timeRequests
);
