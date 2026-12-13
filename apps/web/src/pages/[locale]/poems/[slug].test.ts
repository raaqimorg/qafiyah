import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SSRManifest } from 'astro';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/server/cache', () => ({ CACHE_HTML: 'cache-html', CACHE_NONE: 'cache-none' }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));

import { SITE_URL } from '@/lib/constants/config';
import { apiServer } from '@/lib/server/client';
import { failure, ok, okIn } from '@/test/api-results';

import TranslatedPoemPage from './[slug].astro';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

const TERM = { name: 'Term', slug: 'term' };

const POEM = {
  slug: 'rHUD',
  title: 'Halt, Let Us Weep',
  verses: [['Halt, friends both, let us weep', 'for a beloved and a dwelling']],
  verseCount: 1,
  sample: '',
  keywords: '',
  poet: { name: 'Imru al-Qais', slug: 'lVoU', hasAvatar: false, isAnonymous: false },
  era: TERM,
  meter: { name: 'Al-Tawil', slug: 'altawil' },
  theme: TERM,
  rhyme: TERM,
  poemType: TERM,
  recensions: [],
  relatedPoems: [],
  translation: {
    locale: 'en',
    translator: 'A. Translator',
    original: { title: 'قفا نبك من ذكرى حبيب ومنزل', poetName: 'امرؤ القيس' },
  },
};

async function render(url: string, params: Record<string, string>) {
  const container = await AstroContainer.create({
    manifest: { trailingSlash: 'never' } as SSRManifest,
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToResponse(TranslatedPoemPage, {
    request: new Request(url),
    params,
  });
}

function answer(poem: ReturnType<typeof ok> | ReturnType<typeof failure>) {
  get.mockImplementation((path: string) =>
    path === '/locales' ? ok({ data: [{ locale: 'en' }] }) : poem
  );
}

beforeEach(() => {
  get.mockReset();
});

describe('GET /[locale]/poems/[slug]', () => {
  it('renders the translation in its own language and direction with links to the original', async () => {
    answer(okIn({ data: POEM }, 'en'));
    const response = await render(`${SITE_URL}/en/poems/rHUD`, { locale: 'en', slug: 'rHUD' });
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('<html lang="en" dir="ltr"');
    expect(html).toContain(`<link rel="canonical" href="${SITE_URL}/en/poems/rHUD">`);
    expect(html).toContain(`<link rel="alternate" hreflang="ar" href="${SITE_URL}/poems/rHUD">`);
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${SITE_URL}/en/poems/rHUD">`);
    expect(html).toContain(
      `<link rel="alternate" hreflang="x-default" href="${SITE_URL}/poems/rHUD">`
    );
    expect(html).toContain('<meta property="og:locale" content="en_US">');
    expect(html).toContain('<meta property="og:locale:alternate" content="ar_AR">');
    expect(html).toContain(`"translationOfWork":{"@id":"${SITE_URL}/poems/rHUD#creativework"}`);
    expect(html).toContain('href="/poems/rHUD"');
  });

  it.each(['ar', 'xx'])('rewrites /%s to the 404 page without asking the API', async (locale) => {
    await expect(
      render(`${SITE_URL}/${locale}/poems/rHUD`, { locale, slug: 'rHUD' })
    ).rejects.toThrow('/404');
    expect(get).not.toHaveBeenCalled();
  });

  it('rewrites to the 404 page when the poem has no translation', async () => {
    answer(failure(404));
    await expect(
      render(`${SITE_URL}/en/poems/rHUD`, { locale: 'en', slug: 'rHUD' })
    ).rejects.toThrow('/404');
  });

  it('rewrites to the 404 page when the API answers in Arabic, as for a recension', async () => {
    answer(okIn({ data: POEM }, 'ar'));
    await expect(
      render(`${SITE_URL}/en/poems/rHUD`, { locale: 'en', slug: 'rHUD' })
    ).rejects.toThrow('/404');
  });

  it('redirects a URL with a query string to the canonical one', async () => {
    const response = await render(`${SITE_URL}/en/poems/rHUD?utm_source=x`, {
      locale: 'en',
      slug: 'rHUD',
    });
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/en/poems/rHUD');
  });
});
