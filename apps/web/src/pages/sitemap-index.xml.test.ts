import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/server/published-locales', () => ({ listPublishedLocales: vi.fn() }));

import { SITE_URL } from '@/env';
import { apiServer } from '@/lib/server/client';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { fakeContext } from '@/test/context';

import { GET } from './sitemap-index.xml';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;
const locales = vi.mocked(listPublishedLocales);

describe('GET /sitemap-index.xml', () => {
  it('lists the root, poets, and taxonomies sitemaps plus one sitemap per page of poem slugs', async () => {
    locales.mockResolvedValue([]);
    get.mockResolvedValue({
      data: { data: { totalCount: 45001 } },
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
    locales.mockResolvedValue([]);
    get.mockResolvedValue({
      data: { data: { totalCount: 10 } },
      response: new Response(null, { status: 200 }),
    });
    const text = await (await GET(fakeContext())).text();
    const paths = ['root', 'poems/1', 'poets', 'taxonomies', 'words'];
    expect(text).toBe(
      `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths
        .map((path) => `<sitemap><loc>${SITE_URL}/sitemap/${path}.xml</loc></sitemap>`)
        .join('')}</sitemapindex>`
    );
  });

  it('keeps the exact index when the published locales are unknown', async () => {
    locales.mockResolvedValue([]);
    get.mockResolvedValue({
      data: { data: { totalCount: 10 } },
      response: new Response(null, { status: 200 }),
    });
    const text = await (await GET(fakeContext())).text();
    expect(text).not.toContain('/sitemap/en/');
  });

  it('adds every sitemap of a published locale', async () => {
    locales.mockResolvedValue(['en']);
    get.mockResolvedValue({
      data: { data: { totalCount: 45001 } },
      response: new Response(null, { status: 200 }),
    });
    const text = await (await GET(fakeContext())).text();
    expect(text).toContain('/sitemap/en/pages.xml');
    expect(text).toContain('/sitemap/en/poems/2.xml');
    expect(text).toContain('/sitemap/en/poets.xml');
    expect(text).toContain('/sitemap/en/words.xml');
  });
});
