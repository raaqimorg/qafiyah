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

  it('opens and closes the mobile menu with one collapsed toggle button', async () => {
    const html = await renderNav('/');
    expect(html).toMatch(
      /<button[^>]*id="qaf-menu-toggle"[^>]*aria-controls="qaf-mobile-menu"[^>]*aria-expanded="false"/
    );
    expect(html).not.toContain('qaf-menu-close');
  });

  it('starts with the mobile menu hidden inside the main navigation', async () => {
    const html = await renderNav('/');
    expect(html).toMatch(
      /<nav[^>]*aria-label="القائمة الرئيسية"[\s\S]*id="qaf-mobile-menu" hidden/
    );
    expect(html.match(/<nav/g)).toHaveLength(1);
  });
});
