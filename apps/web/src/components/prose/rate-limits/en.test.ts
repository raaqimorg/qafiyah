import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';

import RateLimits from './en.astro';

describe('English rate limits', () => {
  it('wraps a row and its tier label so a badge and an amount never leave the screen', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(RateLimits, { props: { plan: 'free' } });
    expect(html).toMatch(/<li class="[^"]*\bflex-wrap\b/);
    expect(html).toMatch(/<span class="flex flex-wrap items-center gap-2 text-text">/);
    expect(html).toContain('Your plan');
  });
});
