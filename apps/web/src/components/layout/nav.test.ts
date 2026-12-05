import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import Nav from './nav.astro';

async function renderNav(path: string): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(Nav, { request: new Request(`http://localhost${path}`) });
}

describe('Nav', () => {
  it('marks the current section as the current page in both menus', async () => {
    const html = await renderNav('/poets/oNbs');
    expect(html.match(/href="\/poets"[^>]*aria-current="page"/g)).toHaveLength(2);
    expect(html).not.toMatch(/href="\/"[^>]*aria-current="page"/);
  });

  it('renders the mobile menu as a dialog', async () => {
    const html = await renderNav('/');
    expect(html).toMatch(/<dialog[^>]*id="qaf-mobile-menu"/);
  });

  it('focuses the menu itself on open, not its close button', async () => {
    const html = await renderNav('/');
    expect(html).toMatch(/<dialog[^>]*id="qaf-mobile-menu"[^>]*autofocus/);
  });
});
