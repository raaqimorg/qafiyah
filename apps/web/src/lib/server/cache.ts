import { IS_DEV } from '@/env';
import { SECONDS_PER_HOUR } from '@qafiyah/config';

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_DAY = 24 * SECONDS_PER_HOUR;

type CacheControlOptions = {
  readonly maxAgeSeconds: number;
  readonly staleWhileRevalidateSeconds: number;
  readonly sharedMaxAgeSeconds?: number;
};

export function cacheControl({
  maxAgeSeconds,
  staleWhileRevalidateSeconds,
  sharedMaxAgeSeconds,
}: CacheControlOptions): string {
  const shared = sharedMaxAgeSeconds === undefined ? '' : `s-maxage=${sharedMaxAgeSeconds}, `;
  return `public, max-age=${maxAgeSeconds}, ${shared}stale-while-revalidate=${staleWhileRevalidateSeconds}`;
}

export function htmlCacheControl(isDev: boolean): string {
  return isDev
    ? 'no-store'
    : cacheControl({
        maxAgeSeconds: 1 * SECONDS_PER_MINUTE,
        staleWhileRevalidateSeconds: 10 * SECONDS_PER_MINUTE,
        sharedMaxAgeSeconds: 1 * SECONDS_PER_DAY,
      });
}

export const CACHE_HTML = htmlCacheControl(IS_DEV);
export const CACHE_SITEMAP = cacheControl({
  maxAgeSeconds: 5 * SECONDS_PER_MINUTE,
  staleWhileRevalidateSeconds: 5 * SECONDS_PER_MINUTE,
  sharedMaxAgeSeconds: 1 * SECONDS_PER_DAY,
});
export const CACHE_WELL_KNOWN = cacheControl({
  maxAgeSeconds: 1 * SECONDS_PER_DAY,
  staleWhileRevalidateSeconds: 1 * SECONDS_PER_DAY,
});
export const CACHE_SEARCH = cacheControl({
  maxAgeSeconds: 5 * SECONDS_PER_MINUTE,
  staleWhileRevalidateSeconds: 1 * SECONDS_PER_DAY,
});
export const CACHE_NO_STORE = 'no-store';
