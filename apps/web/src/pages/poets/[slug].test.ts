import { readFileSync } from 'node:fs';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SSRManifest } from 'astro';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/server/cache', () => ({ CACHE_HTML: 'cache-html', CACHE_NO_STORE: 'cache-none' }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));
vi.mock('@/lib/server/published-locales', () => ({ listPublishedLocales: vi.fn() }));

import { reportError } from '@/lib/observability/report-error';
import { apiServer } from '@/lib/server/client';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { failure, ok, okInLocale } from '@/test/api-results';

import PoetPage from './[slug].astro';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const POET = { name: 'قبيصة', slug: 'oNbs', era: { name: 'جاهلي', slug: 'jahili' }, poemCount: 2 };
const POEMS = {
  data: [
    {
      title: 'لم أر خيلا',
      slug: 'kdmy',
      poet: { name: 'قبيصة', slug: 'oNbs', hasAvatar: false, isAnonymous: false },
      meter: { name: 'الطويل', slug: 'altawil' },
    },
  ],
  totalCount: 1,
  nextCursor: null,
  previousCursor: null,
};
const FACETS = {
  data: {
    meters: [
      { name: 'الطويل', slug: 'altawil', poemCount: 1 },
      { name: 'الوافر', slug: 'alwafir', poemCount: 1 },
    ],
    rhymes: [],
    themes: [],
  },
};

function answer(facets: ReturnType<typeof okInLocale> | ReturnType<typeof failure>) {
  vi.mocked(listPublishedLocales).mockResolvedValue([]);
  get.mockImplementation((path: string) => {
    if (path === '/poets/{slug}') return okInLocale({ data: POET }, 'ar');
    if (path === '/poems') return ok(POEMS);
    return facets;
  });
}

async function render(url: string, slug = 'oNbs') {
  const container = await AstroContainer.create({
    manifest: { trailingSlash: 'never' } as SSRManifest,
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToResponse(PoetPage, {
    request: new Request(url),
    params: { slug },
  });
}

beforeEach(() => {
  get.mockReset();
  vi.mocked(reportError).mockReset();
});

describe('GET /poets/[slug]', () => {
  it('looks up a slug with Arabic letters, instead of failing on a redirect to it', async () => {
    answer(okInLocale(FACETS, 'ar'));
    const response = await render(
      `https://qafiyah.com/poets/${encodeURIComponent('الفرزدق')}`,
      'الفرزدق'
    );
    expect(get).toHaveBeenCalledWith('/poets/{slug}', expect.anything());
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/poets/oNbs');
  });

  it('draws the avatar placeholder as a still background with no running animation', async () => {
    vi.mocked(listPublishedLocales).mockResolvedValue([]);
    get.mockImplementation((path: string) => {
      if (path === '/poets/{slug}') return okInLocale({ data: { ...POET, hasAvatar: true } }, 'ar');
      if (path === '/poems') return ok(POEMS);
      return okInLocale(FACETS, 'ar');
    });
    const html = await (await render('https://qafiyah.com/poets/oNbs')).text();
    expect(html).toMatch(/<img [^>]*class="[^"]*bg-surface-sunken/);
    expect(html).toMatch(/<img [^>]*alt=""/);
    expect(html).not.toMatch(/["\s]animate-pulse/);
  });

  it('lets the poet header wrap and the name break, so a narrow screen keeps the name readable', async () => {
    vi.mocked(listPublishedLocales).mockResolvedValue([]);
    get.mockImplementation((path: string) => {
      if (path === '/poets/{slug}') return okInLocale({ data: { ...POET, hasAvatar: true } }, 'ar');
      if (path === '/poems') return ok(POEMS);
      return okInLocale(FACETS, 'ar');
    });
    const html = await (await render('https://qafiyah.com/poets/oNbs')).text();
    expect(html).toMatch(/<div class="[^"]*\bflex-wrap\b[^"]*">\s*<img /);
    expect(html).toMatch(/<h1 class="[^"]*\bwrap-anywhere\b/);
    expect(html).toMatch(/<div class="[^"]*\bbasis-56\b[^"]*">\s*<div class="flex items-start/);
  });

  it('styles the biography show-more toggle as a quiet note, not in the brand color', async () => {
    vi.mocked(listPublishedLocales).mockResolvedValue([]);
    get.mockImplementation((path: string) => {
      if (path === '/poets/{slug}')
        return okInLocale({ data: { ...POET, biography: 'كلمة '.repeat(200) } }, 'ar');
      if (path === '/poems') return ok(POEMS);
      return okInLocale(FACETS, 'ar');
    });
    const html = await (await render('https://qafiyah.com/poets/oNbs')).text();
    const toggle =
      /<button[^>]*id="poet-biography-toggle"[^>]*class="([^"]*)"|<button[^>]*class="([^"]*)"[^>]*id="poet-biography-toggle"/.exec(
        html
      );
    const classes = (toggle?.[1] ?? toggle?.[2] ?? '').split(' ');
    expect(classes).toContain('text-text-subtle');
    expect(classes).not.toContain('text-brand');
  });

  it('shows the filters and caches the page when the facets load', async () => {
    answer(okInLocale(FACETS, 'ar'));
    const response = await render('https://qafiyah.com/poets/oNbs');
    expect(response.headers.get('cache-control')).toBe('cache-html');
    expect(await response.text()).toMatch(
      /<button(?=[^>]*data-filters-toggle)(?=[^>]*aria-controls="poet-filters")/
    );
  });

  it('renders the poems without the filters, reports, and skips caching when the facets fail', async () => {
    answer(failure(500));
    const response = await render('https://qafiyah.com/poets/oNbs');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('cache-none');
    const html = await response.text();
    expect(html).not.toContain('data-filters-toggle');
    expect(html).toContain('لم أر خيلا');
    expect(reportError).toHaveBeenCalledOnce();
  });

  it('server-renders a filtered URL with its poems, match count, and clear link, without indexing it', async () => {
    answer(okInLocale(FACETS, 'ar'));
    const response = await render('https://qafiyah.com/poets/oNbs?meter=altawil');
    const html = await response.text();
    expect(html).toContain('لم أر خيلا');
    expect(html).toContain('text-text-subtle">قصيدة</p>');
    expect(html).toContain('مسح الكل');
    expect(html).toContain('noindex');
  });

  it('redirects reordered filters and an unknown parameter to the canonical URL with one poet lookup', async () => {
    answer(okInLocale(FACETS, 'ar'));
    const response = await render(
      'https://qafiyah.com/poets/oNbs?meter=alwafir&meter=altawil&meter=alwafir&utm_source=x'
    );
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/poets/oNbs?meter=altawil&meter=alwafir');
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/poets/{slug}']);
  });

  it('sends a former slug with a stray parameter to the kept slug in one redirect', async () => {
    answer(okInLocale(FACETS, 'ar'));
    const response = await render('https://qafiyah.com/poets/APCy?fbclid=x', 'APCy');
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/poets/oNbs');
  });

  it('links the same filtered view in English from the footer, and prints no hreflang on the noindex page', async () => {
    answer(okInLocale(FACETS, 'ar'));
    vi.mocked(listPublishedLocales).mockResolvedValue(['en']);
    const html = await (await render('https://qafiyah.com/poets/oNbs?meter=altawil')).text();
    expect(html).toMatch(/<a href="\/en\/poets\/oNbs\?meter=altawil" hreflang="en"/i);
    expect(html).not.toContain('<link rel="alternate"');
  });

  it('centers the share button on the title line with the wrapper alone, without a nudge', () => {
    const source = readFileSync(new URL('./[slug].astro', import.meta.url), 'utf8');
    expect(source).toContain('h-(--title-leading)');
    expect(source).not.toContain('translate-y-0.5');
  });
});
