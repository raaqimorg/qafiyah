import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';

import CodeBlock from './code-block.astro';

async function render(locale: 'ar' | 'en'): Promise<string> {
  const container = await AstroContainer.create();
  return await container.renderToString(CodeBlock, {
    request: new Request('http://localhost/'),
    props: { code: 'curl https://api.example.com/v1/poems' },
    locals: { locale },
  });
}

describe('CodeBlock', () => {
  it('lets a keyboard reach and scroll a long block, and names it', async () => {
    const html = await render('en');
    const pre = /<pre[^>]*>/.exec(html)?.[0] ?? '';
    expect(pre).toContain('tabindex="0"');
    expect(pre).toContain('role="region"');
    expect(pre).toContain('aria-label="Code example"');
    expect(pre).toContain('dir="ltr"');
    expect(html).toContain('<code>curl https://api.example.com/v1/poems</code>');
  });

  it('names the block in Arabic on Arabic pages', async () => {
    expect(await render('ar')).toContain('aria-label="مثال برمجي"');
  });
});
