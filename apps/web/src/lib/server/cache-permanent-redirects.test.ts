import { describe, expect, it } from 'vitest';

import { CACHE_HTML } from './cache';
import { cachePermanentRedirects } from './cache-permanent-redirects';

import type { APIContext } from 'astro';

async function run(status: number, headers: Record<string, string>): Promise<Response> {
  const response = new Response(null, { status, headers });
  return await cachePermanentRedirects({} as APIContext, () => Promise.resolve(response));
}

describe('cachePermanentRedirects', () => {
  it('gives a permanent redirect the page cache time', async () => {
    const response = await run(301, { location: '/meters/alwafir' });
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/meters/alwafir');
    expect(response.headers.get('cache-control')).toBe(CACHE_HTML);
  });

  it('keeps the cache time a redirect already sets', async () => {
    const response = await run(301, { location: '/login', 'cache-control': 'no-store' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('leaves temporary redirects and pages untouched', async () => {
    expect((await run(302, { location: '/account' })).headers.has('cache-control')).toBe(false);
    expect((await run(200, {})).headers.has('cache-control')).toBe(false);
  });
});
