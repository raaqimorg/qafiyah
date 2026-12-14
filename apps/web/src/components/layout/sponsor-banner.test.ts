import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';

import SponsorBanner from './sponsor-banner.astro';

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const TEXT_SPONSOR = {
  name: 'Name',
  line: 'A line about the sponsor',
  action: 'Visit the site',
  logo: '<circle cx="32" cy="32" r="30" />',
  url: 'https://example.com',
};

async function renderBanner(sponsor?: typeof TEXT_SPONSOR): Promise<string> {
  const container = await AstroContainer.create();
  return await container.renderToString(SponsorBanner, {
    request: new Request('http://localhost/'),
    props: { sponsor },
    locals: {},
  });
}

describe('SponsorBanner', () => {
  it('rounds the fallback dash like the banner, since Safari ignores the CSS rx property', () => {
    const radius = read('../../styles/globals.css').match(/--radius-md: (\d+)px;/u)?.[1];
    const rx = read('./sponsor-banner.astro').match(/rx="(\d+)"/u)?.[1];
    expect(radius).toBeDefined();
    expect(rx).toBe(radius);
  });

  it('names a text sponsor link by its visible words, so voice control can say what it shows', async () => {
    const html = await renderBanner(TEXT_SPONSOR);
    const link = /<a [^>]*rel="sponsored[^>]*>/.exec(html)?.[0] ?? '';
    expect(link).not.toBe('');
    expect(link).not.toContain('aria-label');
  });

  it('gives an image sponsor link the 44 px touch height', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(SponsorBanner, {
      request: new Request('http://localhost/'),
      props: { sponsor: { name: 'Example', image: '/x.png', url: 'https://example.com' } },
      locals: {},
    });
    const link = /<a [^>]*rel="sponsored[^>]*>/.exec(html)?.[0] ?? '';
    expect(link).toContain('min-h-control-md');
  });

  it('sets the action words of a text sponsor in the regular weight of the type scale', async () => {
    const html = await renderBanner(TEXT_SPONSOR);
    expect(html).not.toContain('font-bold');
  });

  it('keeps the action words of a text sponsor on one line', async () => {
    const html = await renderBanner(TEXT_SPONSOR);
    expect(html).toMatch(/<span class="[^"]*whitespace-nowrap[^"]*">Visit the site<\/span>/);
  });

  it('draws one border beam around the link', async () => {
    const html = await renderBanner(TEXT_SPONSOR);
    expect(html.match(/class="sponsor-beam"/g)).toHaveLength(1);
  });
});
