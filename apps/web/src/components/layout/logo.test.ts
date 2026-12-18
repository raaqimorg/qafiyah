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

  it('crops each logo to its ink, so its edges sit on the page gutter', async () => {
    const container = await AstroContainer.create();
    const arabic = await container.renderToString(Logo);
    expect(arabic).toContain('viewBox="1 0.17 46.46 48"');
  });

  it('draws the English wordmark for English pages, at the Arabic height', async () => {
    const container = await AstroContainer.create();
    const arabic = await container.renderToString(Logo);
    const english = await container.renderToString(Logo, { props: { locale: 'en' } });
    expect(english).not.toBe(arabic);
    expect(english).toContain('viewBox="55.78 -1126.38 3101.57 1609.1"');
    expect(english).toContain('height="48"');
    expect(english).toContain('fill="currentColor"');
    expect(english).not.toContain('fill="black"');
  });
});
