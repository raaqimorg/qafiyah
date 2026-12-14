import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import PoemListSection from './poem-list-section.astro';

async function render(props: Record<string, unknown>) {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(PoemListSection, { props });
}

const ITEM = { title: 'قفا نبك', subtitle: '٩٤ بيتا', href: '/poems/pxyk' };

describe('PoemListSection', () => {
  it('heads the section with an h2 and each poem with an h3', async () => {
    const html = await render({ heading: 'روايات أخرى', items: [ITEM] });
    expect(html).toMatch(/<h2[^>]*>روايات أخرى<\/h2>/);
    expect(html).toMatch(/<h3[^>]*>/);
    expect(html).not.toMatch(/<h4[^>]*>/);
    expect(html).toContain('href="/poems/pxyk"');
  });

  it('lays the poems out in the shared two-column grid', async () => {
    const html = await render({ heading: 'قصائد', items: [ITEM] });
    expect(html).toMatch(/class="[^"]*grid-cols-1[^"]*sm:grid-cols-2/);
  });

  it('renders nothing for an empty list with no empty text', async () => {
    expect((await render({ heading: 'روايات أخرى', items: [] })).trim()).toBe('');
  });

  it('shows the shared empty state when an empty list has empty text', async () => {
    const html = await render({ heading: 'قصائد', items: [], emptyText: 'لا قصائد مشابهة' });
    expect(html).toContain('لا قصائد مشابهة');
    expect(html).toContain('<h2');
  });
});
