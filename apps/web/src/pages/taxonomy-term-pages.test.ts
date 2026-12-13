import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SSRManifest } from 'astro';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/server/cache', () => ({ CACHE_HTML: 'cache-html', CACHE_NONE: 'cache-none' }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));

import { apiServer } from '@/lib/server/client';
import { failure, ok, okIn } from '@/test/api-results';

import CollectionPage from './collections/[slug].astro';
import MeterPage from './meters/[slug].astro';
import RhymePage from './rhymes/[slug].astro';
import ThemePage from './themes/[slug].astro';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const PAGES = [
  ['meters', MeterPage],
  ['rhymes', RhymePage],
  ['themes', ThemePage],
  ['collections', CollectionPage],
] as const;

async function render(page: (typeof PAGES)[number][1], url: string) {
  const container = await AstroContainer.create({
    manifest: { trailingSlash: 'never' } as SSRManifest,
  });
  return await container.renderToResponse(page, {
    request: new Request(url),
    params: { slug: 'altawil' },
  });
}

beforeEach(() => {
  get.mockReset();
  get.mockImplementation(() => failure(404));
});

describe.each(PAGES)('GET /%s/[slug]', (section, page) => {
  const base = `https://qafiyah.com/${section}/altawil`;

  it.each([
    ['?utm_source=x', `/${section}/altawil`],
    ['?page=2', `/${section}/altawil`],
    ['?cursor=', `/${section}/altawil`],
    ['?cursor=a&cursor=b', `/${section}/altawil?cursor=a`],
  ])('redirects %s to the canonical URL without calling the API', async (query, canonical) => {
    const response = await render(page, `${base}${query}`);
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(canonical);
    expect(get).not.toHaveBeenCalled();
  });

  it('sends the canonical URL itself on to the API', async () => {
    await render(page, `${base}?cursor=a`).catch(() => undefined);
    expect(get).toHaveBeenCalledWith('/poems', {
      params: { query: expect.objectContaining({ cursor: 'a' }) },
    });
  });

  it('redirects a cursor that leads back to the first page to the bare URL', async () => {
    get.mockImplementation((path: string) =>
      path === '/poems'
        ? ok({
            data: [
              {
                title: 'ت',
                slug: 'p1',
                poet: { name: 'ش', slug: 'poet-x', hasAvatar: false, isAnonymous: false },
                meter: { name: 'الطويل', slug: 'altawil' },
              },
            ],
            total: 31,
            next: 'n',
            prev: null,
          })
        : okIn({ data: { name: 'الطويل', slug: 'altawil', poemsCount: 31 } }, 'ar')
    );
    const response = await render(page, `${base}?cursor=b`);
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(`/${section}/altawil`);
  });
});
