import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import DevelopersAr from './ar.astro';
import DevelopersEn from './en.astro';

describe('Arabic developers copy', () => {
  it('isolates every Latin run in running text', async () => {
    const container = await AstroContainer.create({
      renderers: await loadRenderers([getContainerRenderer()]),
    });
    const html = await container.renderToString(DevelopersAr);
    const text = html
      .split(/<(bdi|code|pre|a|script|style)\b[^>]*>[\s\S]*?<\/\1>/)
      .filter((_, index) => index % 2 === 0)
      .join(' ')
      .split(/<[^>]*>/)
      .join(' ');
    expect(text.match(/[A-Za-z]{2,}/g) ?? []).toEqual([]);
  });

  it.each([
    ['ar', DevelopersAr],
    ['en', DevelopersEn],
  ])('gives each code block of the %s page its own name', async (_locale, component) => {
    const container = await AstroContainer.create({
      renderers: await loadRenderers([getContainerRenderer()]),
    });
    const html = await container.renderToString(component);
    const names = [...html.matchAll(/<pre[^>]*aria-label="([^"]*)"/g)].map(([, name]) => name);
    expect(names).toHaveLength(3);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(['ar.astro', 'en.astro'])(
    '%s keeps its header buttons inside a narrow screen',
    (name) => {
      const source = readFileSync(join(import.meta.dirname, name), 'utf8');
      expect(source).not.toContain('INLINE_LINK');
      expect(source).toContain("buttonVariants({ size: 'lg', wrap: true })");
    }
  );
});
