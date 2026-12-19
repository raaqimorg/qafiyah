import { fetchRandomPoemSlug } from '@/lib/api/random-poem';
import { pathForLocale, pageLocale } from '@/lib/i18n/locales';
import { reportError } from '@/lib/observability/report-error';
import { STATIC_API_KEY_INTERNAL, INTERNAL_API_URL } from '@/lib/server/env';
import { currentRequestId, REQUEST_ID_HEADER } from '@/lib/server/request-id';
import { poemUrl } from '@/lib/urls';
import { API_KEY_HEADER } from '@qafiyah/config';

import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = async ({ locals, rewrite }) => {
  const requestId = currentRequestId();
  const result = await fetchRandomPoemSlug(INTERNAL_API_URL, {
    headers: {
      ...(STATIC_API_KEY_INTERNAL ? { [API_KEY_HEADER]: STATIC_API_KEY_INTERNAL } : {}),
      ...(requestId === undefined ? {} : { [REQUEST_ID_HEADER]: requestId }),
    },
  });
  if (result.isErr()) {
    console.error('random poem redirect failed', result.error);
    reportError('random poem redirect failed', result.error, {
      feature: 'random-poem',
      tags: { surface: 'server', error_kind: result.error.kind },
    });
    return await rewrite('/500');
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: pathForLocale(pageLocale(locals), poemUrl(result.value)),
      'Cache-Control': 'no-store',
    },
  });
};
