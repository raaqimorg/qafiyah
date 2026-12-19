import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SSRManifest } from 'astro';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/server/cache', () => ({ CACHE_HTML: 'cache-html', CACHE_NO_STORE: 'cache-none' }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));

import { apiServer } from '@/lib/server/client';
import { failure, ok, okInLocale } from '@/test/api-results';

import TaxonomyTermPage from './[taxonomy]/[slug].astro';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const SECTIONS = ['eras', 'meters', 'rhymes', 'themes', 'collections'] as const;

async function render(taxonomy: string, url: string) {
  const container = await AstroContainer.create({
    manifest: { trailingSlash: 'never' } as SSRManifest,
  });
  return await container.renderToResponse(TaxonomyTermPage, {
    request: new Request(url),
    params: { taxonomy, slug: 'altawil' },
  });
}

beforeEach(() => {
  get.mockReset();
  get.mockImplementation(() => failure(404));
});

describe.each(SECTIONS)('GET /%s/[slug]', (section) => {
  const base = `https://qafiyah.com/${section}/altawil`;

  it.each([
    ['?utm_source=x', `/${section}/altawil`],
    ['?page=2', `/${section}/altawil`],
    ['?cursor=', `/${section}/altawil`],
    ['?cursor=a&cursor=b', `/${section}/altawil?cursor=a`],
    ['?cursor=a&page=57', `/${section}/altawil?cursor=a`],
  ])('redirects %s to the canonical URL without calling the API', async (query, canonical) => {
    const response = await render(section, `${base}${query}`);
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(canonical);
    expect(get).not.toHaveBeenCalled();
  });

  it('sends the canonical URL itself on to the API', async () => {
    await render(section, `${base}?cursor=a`).catch(() => undefined);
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
            totalCount: 31,
            nextCursor: 'n',
            previousCursor: null,
          })
        : okInLocale({ data: { name: 'الطويل', slug: 'altawil', poemCount: 31 } }, 'ar')
    );
    const response = await render(section, `${base}?cursor=b`);
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(`/${section}/altawil`);
  });
});

describe('GET /[taxonomy]/[slug] with a section that does not exist', () => {
  it('asks the API for nothing', async () => {
    await render('poets-x', 'https://qafiyah.com/poets-x/altawil').catch(() => undefined);
    expect(get).not.toHaveBeenCalled();
  });
});
