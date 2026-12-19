import createClient from 'openapi-fetch';

import { serializeQuery } from '@/lib/api/query-string';
import { API_KEY_HEADER, API_V1_PREFIX } from '@qafiyah/config';

import { STATIC_API_KEY_INTERNAL, INTERNAL_API_URL } from './env';
import { currentRequestId, REQUEST_ID_HEADER } from './request-id';

import type { paths } from '@/lib/generated/openapi/schema.gen';

const SSR_FETCH_TIMEOUT_MILLISECONDS = 10_000;

function headersWithRequestId(input: Request): Headers {
  const headers = new Headers(input.headers);
  const requestId = currentRequestId();
  if (requestId !== undefined) headers.set(REQUEST_ID_HEADER, requestId);
  return headers;
}

const fetchWithTimeout = (input: Request): Promise<Response> =>
  fetch(
    new Request(input, {
      headers: headersWithRequestId(input),
      signal: AbortSignal.any([input.signal, AbortSignal.timeout(SSR_FETCH_TIMEOUT_MILLISECONDS)]),
    })
  );

export const apiServer = createClient<paths>({
  baseUrl: `${INTERNAL_API_URL}${API_V1_PREFIX}`,
  querySerializer: serializeQuery,
  headers: STATIC_API_KEY_INTERNAL ? { [API_KEY_HEADER]: STATIC_API_KEY_INTERNAL } : {},
  fetch: fetchWithTimeout,
});
