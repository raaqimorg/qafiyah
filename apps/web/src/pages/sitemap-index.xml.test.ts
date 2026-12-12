import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));

import { SITE_URL } from '@/lib/constants/config';
import { apiServer } from '@/lib/server/client';
import { fakeContext } from '@/test/context';

import { GET } from './sitemap-index.xml';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

describe('GET /sitemap-index.xml', () => {
  it('lists the root, poets, and taxonomies sitemaps plus one shard per page of poems', async () => {
    get.mockResolvedValue({
      data: { data: { total: 45001 } },
      response: new Response(null, { status: 200 }),
    });
    const response = await GET(fakeContext());
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('<sitemapindex');
    expect(text).toContain('/sitemap/root.xml');
    expect(text).toContain('/sitemap/poems/2.xml');
    expect(text).toContain('/sitemap/poets.xml');
    expect(text).toContain('/sitemap/taxonomies.xml');
    expect(text).toContain('/sitemap/words.xml');
  });

  it('keeps the exact index when no page is translated', async () => {
    get.mockImplementation((path: string) =>
      path === '/translations'
        ? { data: { data: [] }, response: new Response(null, { status: 200 }) }
        : { data: { data: { total: 10 } }, response: new Response(null, { status: 200 }) }
    );
    const text = await (await GET(fakeContext())).text();
    const paths = ['root', 'poems/1', 'poets', 'taxonomies', 'words'];
    expect(text).toBe(
      `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths
        .map((path) => `<sitemap><loc>${SITE_URL}/sitemap/${path}.xml</loc></sitemap>`)
        .join('')}</sitemapindex>`
    );
  });

  it('keeps the exact index when the translation counts fail', async () => {
    get.mockImplementation((path: string) =>
      path === '/translations'
        ? { data: undefined, error: { status: 500 }, response: new Response(null, { status: 500 }) }
        : { data: { data: { total: 10 } }, response: new Response(null, { status: 200 }) }
    );
    const text = await (await GET(fakeContext())).text();
    expect(text).not.toContain('/sitemap/en/');
  });

  it('adds the sitemaps of a translated locale', async () => {
    const counts = {
      poems: 2,
      poets: 1,
      words: 0,
      meters: 1,
      rhymes: 0,
      themes: 0,
      collections: 0,
      feelings: 0,
    };
    get.mockImplementation((path: string) =>
      path === '/translations'
        ? {
            data: { data: [{ locale: 'en', counts }] },
            response: new Response(null, { status: 200 }),
          }
        : { data: { data: { total: 10 } }, response: new Response(null, { status: 200 }) }
    );
    const text = await (await GET(fakeContext())).text();
    expect(text).toContain('/sitemap/en/pages.xml');
    expect(text).toContain('/sitemap/en/poems/1.xml');
    expect(text).toContain('/sitemap/en/poets.xml');
    expect(text).not.toContain('/sitemap/en/words.xml');
  });
});
