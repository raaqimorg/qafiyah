import { findProxiedPath } from '@/lib/api/proxy/allowlist';
import { CACHE_SEARCH } from '@/lib/server/cache';
import { STATIC_API_KEY_INTERNAL, INTERNAL_API_URL } from '@/lib/server/env';
import {
  API_KEY_HEADER,
  API_V1_PREFIX,
  CLOUDFLARE_CONNECTING_IP_HEADER,
  CLIENT_IP_HEADER,
} from '@qafiyah/config';

const PROXY_TIMEOUT_MILLISECONDS = 8000;
const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'etag',
  'retry-after',
] as const;

export type ProxyContext = {
  readonly params: Readonly<Record<string, string | undefined>>;
  readonly request: Request;
  readonly url: URL;
};

export async function proxyRequest({ params, request, url }: ProxyContext): Promise<Response> {
  const path = findProxiedPath(params['path'], url.searchParams);
  if (path === undefined) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  const headers = new Headers();
  if (STATIC_API_KEY_INTERNAL) headers.set(API_KEY_HEADER, STATIC_API_KEY_INTERNAL);
  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch !== null) headers.set('if-none-match', ifNoneMatch);
  const clientIp = request.headers.get(CLIENT_IP_HEADER);
  if (clientIp !== null) headers.set(CLOUDFLARE_CONNECTING_IP_HEADER, clientIp);

  const apiUrl = `${INTERNAL_API_URL}${API_V1_PREFIX}/${path}${url.search}`;
  let upstream: Response;
  try {
    upstream = await fetch(apiUrl, {
      headers,
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MILLISECONDS),
    });
  } catch {
    return new Response(null, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }

  const responseHeaders = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value !== null) responseHeaders.set(name, value);
  }
  if (path === 'search' && (upstream.ok || upstream.status === 304)) {
    responseHeaders.set('cache-control', CACHE_SEARCH);
  }
  if (upstream.status === 304) return new Response(null, { status: 304, headers: responseHeaders });
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
