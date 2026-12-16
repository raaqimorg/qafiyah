import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';

import RateLimits from './ar.astro';

describe('Arabic rate limits', () => {
  it('writes every number in Arabic-Indic digits, like the rest of the Arabic pages', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(RateLimits, { props: {} });
    const text = html.replaceAll(/<code[^>]*>[\s\S]*?<\/code>|<[^>]+>/g, ' ');
    expect(text).not.toMatch(/[0-9]/);
    expect(text).toContain('٦٠');
    expect(text).toContain('١٬٥٠٠');
  });

  it('wraps a row and its tier label so a badge and an amount never leave the screen', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(RateLimits, { props: { plan: 'free' } });
    expect(html).toMatch(/<li class="[^"]*\bflex-wrap\b/);
    expect(html).toMatch(/<span class="flex flex-wrap items-center gap-2 text-text">/);
  });
});
