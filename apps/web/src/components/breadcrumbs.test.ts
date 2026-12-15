import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import Breadcrumbs from './breadcrumbs.astro';

async function render(
  items: readonly { readonly name: string; readonly path: string }[],
  locale: 'ar' | 'en'
): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(Breadcrumbs, {
    request: new Request('http://localhost/en/words/zHmY'),
    props: { items },
    locals: { locale },
  });
}

const items = [
  { name: 'Home', path: '/en' },
  { name: 'Words', path: '/en/words' },
  { name: 'حب', path: '/en/words/zHmY' },
];

describe('Breadcrumbs', () => {
  it('marks an Arabic last crumb on an English page as Arabic', async () => {
    const html = await render(items, 'en');
    expect(html).toMatch(/lang="ar"[^>]*>حب<\/span>/);
  });

  it('leaves English crumbs unmarked', async () => {
    const html = await render(items, 'en');
    expect(html).not.toMatch(/lang="ar">Home/);
  });

  it('adds no language mark on an Arabic page', async () => {
    const html = await render(
      [
        { name: 'الرئيسية', path: '/' },
        { name: 'حب', path: '/words/zHmY' },
      ],
      'ar'
    );
    expect(html).not.toContain('lang=');
  });

  it('wraps a long crumb with no space', async () => {
    const html = await render(items, 'en');
    expect(html).toMatch(/<span[^>]*aria-current="page"[^>]*class="[^"]*wrap-anywhere/);
  });
});
