import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';

import Logo from './logo.astro';

describe('Logo', () => {
  it('draws in the text color, so dark mode needs no filter', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(Logo);
    expect(html).toContain('text-text');
    expect(html).not.toContain('filter-');
    expect(html).not.toContain('fill="black"');
    expect(html).toContain('fill="currentColor"');
  });
});
