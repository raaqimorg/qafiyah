import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SSRManifest } from 'astro';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/server/cache', () => ({ CACHE_HTML: 'cache-html', CACHE_NO_STORE: 'cache-none' }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));
vi.mock('@/lib/server/published-locales', () => ({ listPublishedLocales: vi.fn() }));

import { SITE_URL } from '@/env';
import { apiServer } from '@/lib/server/client';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { failure, ok, okInLocale } from '@/test/api-results';

import PoemPage from './[slug].astro';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;
const locales = vi.mocked(listPublishedLocales);

const SOURCE = 'رواية الأنباري، بضبط فيصل المنصور';
const POEM = {
  title: 'قفا نبك من ذكرى حبيب ومنزل',
  slug: 'rHUD',
  verses: [['قِفا نَبكِ مِن ذكرَى حبيبٍ وَّمنزِلِ', 'بِسَقطِ اللِّوى بينَ الدَّخولِ فحَوْمَلِ']],
  verseCount: 1,
  sample: 'قِفا نَبكِ',
  keywords: 'قفا,نبك',
  poet: { name: 'امرؤ القيس', slug: 'lVoU', hasAvatar: false, isAnonymous: false },
  era: { name: 'جاهلي', slug: 'jahili' },
  meter: { name: 'الطويل', slug: 'altawil' },
  theme: { name: 'غزل', slug: 'ghazal' },
  rhyme: { name: 'اللام', slug: 'l' },
  poemType: { name: 'عمودي', slug: 'amudi' },
  variants: [],
  relatedPoems: [],
};

async function render(url: string, locals: App.Locals = {}, slug = 'rHUD') {
  const container = await AstroContainer.create({
    manifest: { trailingSlash: 'never' } as SSRManifest,
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToResponse(PoemPage, {
    request: new Request(url),
    params: { slug },
    locals,
  });
}

beforeEach(() => {
  get.mockReset();
  locales.mockResolvedValue([]);
});

describe('GET /poems/[slug]', () => {
  it('rewrites to the 404 page without asking the API when the slug is not four letters', async () => {
    await expect(render('https://qafiyah.com/poems/abc', {}, 'abc')).rejects.toThrow('/404');
    expect(get).not.toHaveBeenCalled();
  });

  it('lists other variants with their verse count and variant source on an Arabic page', async () => {
    const variants = [{ title: 'قفا نبك', slug: 'pxyk', verseCount: 94, variantSource: SOURCE }];
    get.mockResolvedValue(okInLocale({ data: { ...POEM, variants } }, 'ar'));
    const html = await (await render('https://qafiyah.com/poems/rHUD')).text();
    expect(html).toContain('href="/poems/pxyk"');
    expect(html).toContain(SOURCE);
  });

  it('lists no variants on an English page, since variants stay Arabic', async () => {
    const variants = [{ title: 'قفا نبك', slug: 'pxyk', verseCount: 94 }];
    get.mockResolvedValue(okInLocale({ data: { ...POEM, variants } }, 'en'));
    const html = await (await render('https://qafiyah.com/en/poems/rHUD', { locale: 'en' })).text();
    expect(html).not.toContain('pxyk');
  });

  it('shows the variant source at the foot of the page, right before the breadcrumbs', async () => {
    get.mockResolvedValue(okInLocale({ data: { ...POEM, variantSource: SOURCE } }, 'ar'));
    const html = await (await render('https://qafiyah.com/poems/rHUD')).text();
    const at = html.indexOf(SOURCE);
    expect(at).toBeGreaterThan(html.indexOf('</main>'));
    expect(at).toBeLessThan(html.indexOf('<nav aria-label="مسار التصفح"'));
  });

  it('names the primary poem of a variant at the foot of the page, with the variant source', async () => {
    get.mockResolvedValue(
      okInLocale(
        { data: { ...POEM, variantSource: SOURCE, variantOf: { title: 'الأصل', slug: 'pRmY' } } },
        'ar'
      )
    );
    const html = await (await render('https://qafiyah.com/poems/rHUD')).text();
    const at = html.indexOf('href="/poems/pRmY"');
    expect(at).toBeGreaterThan(html.indexOf('</main>'));
    expect(at).toBeLessThan(html.indexOf(SOURCE));
  });

  it('shows no variant source line when the poem has none', async () => {
    get.mockResolvedValue(okInLocale({ data: POEM }, 'ar'));
    const response = await render('https://qafiyah.com/poems/rHUD');
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('قفا نبك من ذكرى حبيب ومنزل');
    expect(html).not.toContain(SOURCE);
  });

  it('keeps the Arabic head exactly as before when the poem has no translation', async () => {
    get.mockResolvedValue(okInLocale({ data: POEM }, 'ar'));
    const html = await (await render('https://qafiyah.com/poems/rHUD')).text();
    expect(html.match(/hreflang=/g)).toHaveLength(1);
    expect(html).toContain(`<link rel="alternate" hreflang="ar" href="${SITE_URL}/poems/rHUD">`);
    expect(html).toContain('<meta property="og:locale" content="ar_AR">');
    expect(html).not.toContain('og:locale:alternate');
    expect(html).not.toContain('x-default');
    expect(html).not.toContain('workTranslation');
  });

  it('links a translated poem to its translations in the head and the structured data', async () => {
    locales.mockResolvedValue(['en']);
    get.mockResolvedValue(okInLocale({ data: POEM }, 'ar'));
    const html = await (await render('https://qafiyah.com/poems/rHUD')).text();
    expect(html).toContain(`<link rel="alternate" hreflang="ar" href="${SITE_URL}/poems/rHUD">`);
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${SITE_URL}/en/poems/rHUD">`);
    expect(html).toContain(
      `<link rel="alternate" hreflang="x-default" href="${SITE_URL}/poems/rHUD">`
    );
    expect(html).toContain('<meta property="og:locale:alternate" content="en_US">');
    expect(html).toContain(`"workTranslation":[{"@id":"${SITE_URL}/en/poems/rHUD#creativework"}]`);
  });

  it('lists no translations on a variant, which is never translated', async () => {
    locales.mockResolvedValue(['en']);
    get.mockResolvedValue(
      okInLocale({ data: { ...POEM, variantOf: { title: 'Primary', slug: 'pRmY' } } }, 'ar')
    );
    const html = await (await render('https://qafiyah.com/poems/rHUD')).text();
    expect(html).not.toContain('hreflang="en"');
  });
});

const TRANSLATED = {
  ...POEM,
  title: 'Halt, Let Us Weep',
  verses: [['Halt, friends both, let us weep', 'for a beloved and a dwelling']],
  poet: { name: 'Imru al-Qais', slug: 'lVoU', hasAvatar: false, isAnonymous: false },
  translation: {
    locale: 'en',
    translator: 'A. Translator',
    original: { title: 'قفا نبك من ذكرى حبيب ومنزل', poetName: 'امرؤ القيس' },
  },
};

const ENGLISH: App.Locals = { locale: 'en' };

function answer(poem: ReturnType<typeof ok> | ReturnType<typeof failure>) {
  locales.mockResolvedValue(['en']);
  get.mockResolvedValue(poem);
}

describe('GET /en/poems/[slug] through the shared page', () => {
  it('renders the translation in its own language and direction, with links to the original', async () => {
    answer(okInLocale({ data: TRANSLATED }, 'en'));
    const response = await render(`${SITE_URL}/poems/rHUD`, ENGLISH);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('<html lang="en" dir="ltr"');
    expect(html).toContain(`<link rel="canonical" href="${SITE_URL}/en/poems/rHUD">`);
    expect(html).toContain(`<link rel="alternate" hreflang="ar" href="${SITE_URL}/poems/rHUD">`);
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${SITE_URL}/en/poems/rHUD">`);
    expect(html).toContain('<meta property="og:locale" content="en_US">');
    expect(html).toContain('<meta property="og:locale:alternate" content="ar_AR">');
    expect(html).toContain(`"translationOfWork":{"@id":"${SITE_URL}/poems/rHUD#creativework"}`);
    expect(html).toContain('href="/poems/rHUD" hreflang="ar"');
  });

  it('names the translator under a translated poem and links to the Arabic original', async () => {
    answer(okInLocale({ data: TRANSLATED }, 'en'));
    const html = await (await render(`${SITE_URL}/poems/rHUD`, ENGLISH)).text();
    expect(html).toContain('Translated by A. Translator.');
    expect(html).toContain('Read the original Arabic poem');
  });

  it('styles the link to the original like the note it sits in, not in the brand color', async () => {
    answer(okInLocale({ data: TRANSLATED }, 'en'));
    const html = await (await render(`${SITE_URL}/poems/rHUD`, ENGLISH)).text();
    const link =
      /<a href="\/poems\/rHUD" hreflang="ar"[^>]*>\s*Read the original/.exec(html)?.[0] ?? '';
    expect(link).toContain('text-text-subtle');
    expect(link).not.toContain('text-brand');
  });

  it('says a translation with no translator is a machine translation', async () => {
    const machine = { ...TRANSLATED, translation: { ...TRANSLATED.translation, translator: null } };
    answer(okInLocale({ data: machine }, 'en'));
    const html = await (await render(`${SITE_URL}/poems/rHUD`, ENGLISH)).text();
    expect(html).toContain('Machine translation.');
    expect(html).toContain('Read the original Arabic poem');
  });

  it('rewrites to the 404 page when the poem has no translation', async () => {
    answer(failure(404));
    await expect(render(`${SITE_URL}/poems/rHUD`, ENGLISH)).rejects.toThrow('/404');
  });

  it('rewrites to the 404 page when the API answers in Arabic, as for a variant', async () => {
    answer(okInLocale({ data: TRANSLATED }, 'ar'));
    await expect(render(`${SITE_URL}/poems/rHUD`, ENGLISH)).rejects.toThrow('/404');
  });

  it('shows no variant source line on an English page, since the variant it names is Arabic', async () => {
    answer(okInLocale({ data: { ...TRANSLATED, variantSource: SOURCE } }, 'en'));
    const html = await (await render(`${SITE_URL}/poems/rHUD`, ENGLISH)).text();
    expect(html).not.toContain(SOURCE);
  });

  it('keeps the canonical URL without the query string, as the Arabic page does', async () => {
    answer(okInLocale({ data: TRANSLATED }, 'en'));
    const response = await render(`${SITE_URL}/poems/rHUD?utm_source=x`, ENGLISH);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(
      `<link rel="canonical" href="${SITE_URL}/en/poems/rHUD">`
    );
  });
});
