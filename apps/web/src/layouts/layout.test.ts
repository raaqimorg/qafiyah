import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.doUnmock('@/env');
});

const GA_SCRIPT =
  /<script[^>]+src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-V1K1FNY8WF"/;

async function renderLayout(isRelease: boolean, bare = false): Promise<string> {
  vi.doMock('@/env', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/env')>()),
    IS_RELEASE: isRelease,
  }));
  const { default: Layout } = await import('./layout.astro');
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(Layout, { props: { bare } });
}

describe('Layout', { timeout: 15_000 }, () => {
  it('loads Google Analytics in a release build', async () => {
    expect(await renderLayout(true)).toMatch(GA_SCRIPT);
  });

  it('sets the consent defaults before the Google tag loads', async () => {
    const html = await renderLayout(true);
    const consent = html.indexOf("'consent', 'default'");
    expect(consent).toBeGreaterThan(-1);
    expect(consent).toBeLessThan(html.search(GA_SCRIPT));
    expect(html).toContain('"GB"');
  });

  it('leaves Google Analytics out of a build without a release', async () => {
    expect(await renderLayout(false)).not.toMatch(GA_SCRIPT);
  });

  it('declares the charset as the first element of the head', async () => {
    const html = await renderLayout(false);
    expect(html.indexOf('<meta charset="UTF-8">')).toBe(html.indexOf('<head>') + '<head>'.length);
  });

  it('sets the surface, font, and text color once, on the html element', async () => {
    for (const bare of [false, true]) {
      const html = await renderLayout(false, bare);
      const root = /<html[^>]*class="([^"]*)"/.exec(html)?.[1] ?? '';
      expect(root).toContain('bg-surface font-sans text-text');
      const body = /<body[^>]*class="([^"]*)"/.exec(html)?.[1] ?? '';
      expect(body).not.toMatch(/\b(bg-surface|font-sans|text-text)\b/);
    }
  });

  it('pads the bare and the framed body with the same gutter', async () => {
    for (const bare of [false, true]) {
      const body = /<body[^>]*class="([^"]*)"/.exec(await renderLayout(false, bare))?.[1] ?? '';
      expect(body).toContain('px-(--gutter)');
      expect(body).not.toContain('px-4');
    }
  });

  it('gives the bare layout one shrinkable column so a wide child never widens the page', async () => {
    const body = /<body[^>]*class="([^"]*)"/.exec(await renderLayout(false, true))?.[1] ?? '';
    expect(body.split(' ')).toContain('grid-cols-1');
  });
});
