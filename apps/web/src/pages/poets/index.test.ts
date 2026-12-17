import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SSRManifest } from 'astro';

vi.mock('@/lib/server/client', () => ({ apiServer: { GET: vi.fn() } }));
vi.mock('@/lib/server/cache', () => ({ CACHE_HTML: 'cache-html', CACHE_NO_STORE: 'cache-none' }));
vi.mock('@/lib/observability/report-error', () => ({ reportError: vi.fn() }));

import { SEARCH_FIELD } from '@/components/ui-extended/search-input';
import { apiServer } from '@/lib/server/client';
import { failure, ok } from '@/test/api-results';

import PoetsPage from './index.astro';

const get = apiServer.GET as unknown as ReturnType<typeof vi.fn>;

async function render(url: string) {
  const container = await AstroContainer.create({
    manifest: { trailingSlash: 'never' } as SSRManifest,
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToResponse(PoetsPage, { request: new Request(url) });
}

beforeEach(() => {
  get.mockReset();
  get.mockImplementation(() => failure(404));
});

describe('GET /poets', () => {
  it.each([
    ['/poets?q=%D8%AD%D8%A8&utm_source=x', '/poets?q=%D8%AD%D8%A8'],
    ['/poets?page=2', '/poets'],
    ['/poets?cursor=c&era=abbasi', '/poets?era=abbasi&cursor=c'],
    ['/poets?era=%20abbasi%20', '/poets?era=abbasi'],
  ])('redirects %s to %s without calling the API', async (requested, canonical) => {
    const response = await render(`https://qafiyah.com${requested}`);
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(canonical);
    expect(get).not.toHaveBeenCalled();
  });

  it('builds its search field from the same recipe as the poem search', async () => {
    get.mockImplementation((path: string) =>
      path === '/eras'
        ? ok({ data: [] })
        : ok({ data: [], totalCount: 0, nextCursor: null, previousCursor: null })
    );
    const html = (
      await (await render('https://qafiyah.com/poets?q=%D8%AD%D8%A8')).text()
    ).replaceAll('&amp;', '&');
    for (const part of [
      SEARCH_FIELD.errorRow,
      SEARCH_FIELD.input,
      SEARCH_FIELD.start,
      SEARCH_FIELD.end,
    ]) {
      expect(html).toContain(part);
    }
  });

  it('sends the canonical URL itself on to the API', async () => {
    await render('https://qafiyah.com/poets?era=abbasi&cursor=c').catch(() => undefined);
    expect(get).toHaveBeenCalledWith('/poets', {
      params: { query: { cursor: 'c', era: ['abbasi'] } },
    });
  });

  it('marks the era chip row for the script that scrolls the selected chip into view', async () => {
    get.mockImplementation((path: string) =>
      path === '/eras'
        ? ok({ data: [{ name: 'عباسي', slug: 'abbasi', poetCount: 1, poemCount: 1 }] })
        : ok({ data: [], totalCount: 0, nextCursor: null, previousCursor: null })
    );
    const html = await (await render('https://qafiyah.com/poets?era=abbasi')).text();
    expect(html).toMatch(/<ul [^>]*data-era-chips[^>]*>/);
    expect(html).toMatch(/<nav aria-label="[^"]+"><ul /);
    expect(html).toMatch(/<li><a [^>]*aria-current="page"/);
    expect(html).not.toContain('w-[calc(100%+0.5rem)]');
  });

  it('names the search landmark', async () => {
    get.mockImplementation((path: string) =>
      path === '/eras'
        ? ok({ data: [] })
        : ok({ data: [], totalCount: 0, nextCursor: null, previousCursor: null })
    );
    const html = await (await render('https://qafiyah.com/poets')).text();
    expect(html).toMatch(
      /<form [^>]*role="search"[^>]*aria-label="[^"]+"|<form [^>]*aria-label="[^"]+"[^>]*role="search"/
    );
  });

  it('gives its search field the attributes of the poem search and hides the cancel button with a utility', async () => {
    get.mockImplementation((path: string) =>
      path === '/eras'
        ? ok({ data: [] })
        : ok({ data: [], totalCount: 0, nextCursor: null, previousCursor: null })
    );
    const html = await (await render('https://qafiyah.com/poets')).text();
    const field = /<input [^>]*id="poets-search"[^>]*>/.exec(html)?.[0] ?? '';
    for (const attribute of [
      'type="search"',
      'inputmode="search"',
      'enterkeyhint="search"',
      'autocomplete="off"',
      'autocorrect="off"',
      'autocapitalize="off"',
      'spellcheck="false"',
    ]) {
      expect(field).toContain(attribute);
    }
    expect(html).not.toMatch(/<style[^>]*>[^<]*::-webkit-search-cancel-button/);
  });
});

describe('/poets Arabic-only error', () => {
  it('ties the shown error to the field and clears the tie when it hides', () => {
    const source = readFileSync(join(import.meta.dirname, 'index.astro'), 'utf8');
    const script = source.slice(source.indexOf('<script>'));
    expect(script).toMatch(/setAttribute\('aria-describedby', 'poets-search-error'\)/);
    expect(script).toMatch(/setAttribute\('aria-invalid', 'true'\)/);
    expect(script).toMatch(/removeAttribute\('aria-describedby'\)/);
    expect(script).toMatch(/removeAttribute\('aria-invalid'\)/);
  });
});
