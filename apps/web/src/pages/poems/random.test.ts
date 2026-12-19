import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SSRManifest } from 'astro';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';

process.env['INTERNAL_API_URL'] = 'http://api.test';
process.env['STATIC_API_KEY_INTERNAL'] = 'internal-key';

import { MESSAGES } from '@/lib/i18n/messages';
import { keepRequestId, REQUEST_ID_HEADER } from '@/lib/server/request-id';
import ServerErrorPage from '@/pages/500.astro';
import { fakeContext } from '@/test/context';
import { failedBody } from '@/test/fetch';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  return await import('./random');
}

describe('GET /poems/random', () => {
  it('redirects to the poem and is uncacheable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('abcd', { status: 200 }))
    );
    const { GET } = await load();
    const response = await GET(fakeContext({ url: 'https://qafiyah.com/poems/random' }));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/poems/abcd');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('sends the API key and the page request id to the API', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response('abcd'));
    vi.stubGlobal('fetch', fetchMock);
    const { GET } = await load();
    const context = fakeContext({
      url: 'https://qafiyah.com/poems/random',
      headers: { [REQUEST_ID_HEADER]: 'abc123' },
    });
    await keepRequestId(context, async () => await GET(context));
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get(REQUEST_ID_HEADER)).toBe('abc123');
    expect(headers.get('x-api-key')).toBe('internal-key');
  });

  it('redirects an English request to the English poem', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('abcd', { status: 200 }))
    );
    const { GET } = await load();
    const response = await GET(
      fakeContext({ url: 'https://qafiyah.com/poems/random', locals: { locale: 'en' } })
    );
    expect(response.headers.get('location')).toBe('/en/poems/abcd');
  });

  it('renders the 500 page in place when the API keeps failing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x', { status: 500 }))
    );
    const { GET } = await load();
    const response = await GET(fakeContext({ url: 'https://qafiyah.com/poems/random' }));
    expect(response.headers.get('location')).toBeNull();
    expect(await response.json()).toBe('/500');
  });

  it('retries a failed response body and redirects to the poem', async () => {
    const fetch = fetchWithFailedBodies(1);
    vi.stubGlobal('fetch', fetch);
    const { GET } = await load();
    const response = await GET(fakeContext({ url: 'https://qafiyah.com/poems/random' }));
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/poems/abcd');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('renders the 500 page in place after all response bodies fail', async () => {
    const fetch = fetchWithFailedBodies(3);
    vi.stubGlobal('fetch', fetch);
    const { GET } = await load();
    const response = await GET(fakeContext({ url: 'https://qafiyah.com/poems/random' }));
    expect(response.headers.get('location')).toBeNull();
    expect(await response.json()).toBe('/500');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('points the 500 page retry link back at /poems/random', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x', { status: 500 }))
    );
    const container = await AstroContainer.create({
      manifest: { trailingSlash: 'never' } as SSRManifest,
      renderers: await loadRenderers([getContainerRenderer()]),
    });
    container.insertPageRoute('/500', ServerErrorPage);
    const endpoint = (await load()) as unknown as AstroComponentFactory;
    const response = await container.renderToResponse(endpoint, {
      routeType: 'endpoint',
      request: new Request('https://qafiyah.com/poems/random'),
    });
    expect(response.status).toBe(500);
    expect(retryHref(await response.text())).toBe('/poems/random');
  });
});

function retryHref(html: string): string | undefined {
  return new RegExp(`<a href="([^"]*)"[^>]*>\\s*${MESSAGES.ar.errors.retry}\\s*</a>`).exec(
    html
  )?.[1];
}

function fetchWithFailedBodies(failures: number) {
  let calls = 0;
  return vi.fn(async () => {
    calls++;
    if (calls > failures) return new Response('abcd');
    return failedBody(new TypeError('Connection closed'));
  });
}
