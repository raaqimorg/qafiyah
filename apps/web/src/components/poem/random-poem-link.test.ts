import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import RandomPoemLink from './random-poem-link.astro';

async function render(): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(RandomPoemLink, {
    request: new Request('http://localhost/en/about'),
    locals: { locale: 'en' },
  });
}

const source = readFileSync(
  fileURLToPath(new URL('./random-poem-link.astro', import.meta.url)),
  'utf8'
);

describe('RandomPoemLink', () => {
  it('links to the random poem page, so it works without JavaScript', async () => {
    expect(await render()).toContain('href="/en/poems/random"');
  });

  it('lets the visible text name the link in every state', async () => {
    expect(await render()).not.toContain('aria-label');
  });

  it('shows only the idle text until a click', async () => {
    const html = await render();
    expect(html).toMatch(/<span data-status="idle">Random poem<\/span>/);
    expect(html).toMatch(/<span data-status="loading" hidden/);
    expect(html).toMatch(
      /<span data-status="error" hidden[^>]*>Could not load\. Tap to try again\.<\/span>/
    );
  });

  it('keeps an empty status region for the failure text', async () => {
    expect(await render()).toMatch(
      /<span role="status"[^>]*data-failed="Could not load\. Tap to try again\."[^>]*><\/span>/
    );
  });

  it('keeps the hidden label in place while loading, so the link keeps its width, and names the spinner', async () => {
    const html = await render();
    expect(html).toMatch(/<span class="invisible">Random poem<\/span>/);
    expect(html).toMatch(/<span class="sr-only">Random poem<\/span>/);
  });

  it('pads like the other footer links', async () => {
    const html = await render();
    expect(html).toContain(' px-2 ');
    expect(html).toContain('sm:px-3');
  });

  it('does not report a failed connection, which the reader already sees', () => {
    expect(source).toMatch(/if \(result\.error\.kind !== 'network'\) \{\s*reportError\(/);
  });

  it('uses the shared isPlainClick helper', () => {
    expect(source).toContain('isPlainClick(event)');
    expect(source).not.toContain('event.metaKey');
  });
});
