import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';

import CodeBlock from './code-block.astro';

async function render(label: string): Promise<string> {
  const container = await AstroContainer.create();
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
});
