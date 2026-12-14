import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import AdjacentPoems from './adjacent-poems.astro';

async function render() {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(AdjacentPoems, {
    props: {
      prevHref: '/poems/aaaa',
      prevTitle: 'أقول للائمي سفها على ما',
      nextHref: '/poems/bbbb',
      nextTitle: 'بدأت بالفضل في شعر ضرائبه',
      hidden: false,
    },
  });
}

function linkTag(html: string, rel: string): string {
  return html.match(new RegExp(`<a[^>]*rel="${rel}"[^>]*>`))?.[0] ?? '';
}

describe('AdjacentPoems', () => {
  it('lets each link fill half of the row instead of a fixed width', async () => {
    const html = await render();
    for (const rel of ['next', 'prev']) {
      const tag = linkTag(html, rel);
      expect(tag).toContain('flex-1');
      expect(tag).not.toContain('w-40');
    }
  });

  it('keeps each title on one line', async () => {
    const html = await render();
    expect(html).not.toContain('line-clamp-2');
    expect(html.match(/class="[^"]*\btruncate\b[^"]*"/g)?.length).toBe(2);
  });
});
