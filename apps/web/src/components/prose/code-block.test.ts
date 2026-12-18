import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import CodeBlock from './code-block.astro';

async function render(label: string): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(CodeBlock, {
    request: new Request('http://localhost/'),
    props: { code: 'curl https://api.example.com/v1/poems', label },
  });
}

describe('CodeBlock', () => {
  it('lets a keyboard reach and scroll a long block, and names it from the caller', async () => {
    const html = await render('Request example');
    const pre = /<pre[^>]*>/.exec(html)?.[0] ?? '';
    expect(pre).toContain('tabindex="0"');
    expect(pre).toContain('role="region"');
    expect(pre).toContain('aria-label="Request example"');
    expect(pre).toContain('dir="ltr"');
    expect(html).toContain('<code>curl https://api.example.com/v1/poems</code>');
  });

  it('gives each caller its own name', async () => {
    const first = await render('First');
    const second = await render('Second');
    expect(first).toContain('aria-label="First"');
    expect(second).toContain('aria-label="Second"');
  });

  it('offers a copy icon button inside the block, using the shared copy script', async () => {
    const html = await render('Request example');
    const button = /<button[^>]*>/.exec(html)?.[0] ?? '';
    expect(button).toContain('data-copy="curl https://api.example.com/v1/poems"');
    expect(button).toContain('data-copied-label="تم النسخ"');
    expect(button).toContain('data-failed-label="');
    expect(button).toContain('aria-label="نسخ"');
  });
});
