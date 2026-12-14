import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import Recensions from './recensions.astro';

const SOURCE = 'رواية الأنباري، بضبط فيصل المنصور';

async function render(recensions: unknown[], locals: App.Locals = {}) {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(Recensions, { props: { recensions }, locals });
}

describe('Recensions', () => {
  it('names the source of a reading next to its verse count', async () => {
    const html = await render([{ title: 'قفا نبك', slug: 'pxyk', verseCount: 94, source: SOURCE }]);
    expect(html).toContain(SOURCE);
  });

  it('shows only the verse count when a reading has no source', async () => {
    const html = await render([{ title: 'قفا نبك', slug: 'pxyk', verseCount: 94 }]);
    expect(html).toContain('pxyk');
    expect(html).not.toContain('رواية الأنباري');
  });

  it('lists no readings on an English page, since readings stay Arabic', async () => {
    const html = await render([{ title: 'قفا نبك', slug: 'pxyk', verseCount: 94 }], {
      locale: 'en',
    });
    expect(html).not.toContain('pxyk');
  });

  it('keeps the Arabic page markup free of language attributes', async () => {
    const html = await render([{ title: 'قفا نبك', slug: 'pxyk', verseCount: 94 }]);
    expect(html).toContain('href="/poems/pxyk"');
    expect(html).not.toContain('lang=');
  });

  it('heads the section with an h2 and each reading with an h3, under the poem h1', async () => {
    const html = await render([{ title: 'قفا نبك', slug: 'pxyk', verseCount: 94 }]);
    expect(html).toMatch(/<h2[^>]*>/);
    expect(html).toMatch(/<h3[^>]*>/);
    expect(html).not.toMatch(/<h4[^>]*>/);
  });
});
