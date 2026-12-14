import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import DevelopersAr from './ar.astro';

describe('Arabic developers copy', () => {
  it('isolates every Latin run in running text', async () => {
    const container = await AstroContainer.create({
      renderers: await loadRenderers([getContainerRenderer()]),
    });
    const html = await container.renderToString(DevelopersAr);
    const text = html
      .replaceAll(/<(bdi|code|pre|a|script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '')
      .replaceAll(/<[^>]+>/g, ' ');
    expect(text.match(/[A-Za-z]{2,}/g) ?? []).toEqual([]);
  });
});
