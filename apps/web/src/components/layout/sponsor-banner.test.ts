import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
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
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(SponsorBanner, {
    request: new Request('http://localhost/'),
    props: { sponsor },
    locals: {},
  });
}

describe('SponsorBanner', () => {
  it('draws its dashed box from the boxed card recipe', () => {
    const banner = read('./sponsor-banner.astro');
    expect(banner).toContain("cardVariants({ variant: 'boxed' })");
    expect(banner).not.toContain('rounded-md border border-dashed border-border-strong');
  });

  it('marks itself so the phone menu leaves it usable', async () => {
    expect(/<aside[^>]*>/.exec(await renderBanner())?.[0] ?? '').toContain('data-sponsor-banner');
  });

  it('raises only the page banner above the open phone menu, not the preview on the sponsorship page', () => {
    expect(read('../../layouts/layout.astro')).toMatch(
      /<SponsorBanner[^>]*class="[^"]*in-data-menu-open:relative in-data-menu-open:z-40/
    );
    expect(read('../prose/sponsorship/banner-preview.astro')).not.toContain('in-data-menu-open');
  });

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
    expect(html).toMatch(
      /<span class="[^"]*whitespace-nowrap[^"]*">Visit the site<span class="whitespace-nowrap">\u2060<svg/
    );
  });

  it('keeps a text sponsor on one line at any width, cutting the sponsor line with the shared ellipsis rather than wrapping', async () => {
    const html = await renderBanner(TEXT_SPONSOR);
    const link = /<a [^>]*class="([^"]*)"/.exec(html)?.[1]?.split(' ') ?? [];
    expect(link).toContain('flex-nowrap');
    expect(link).not.toContain('flex-wrap');
    expect(html).toMatch(/<span class="min-w-0 truncate-ink">\s*Name/);
  });

  it('keeps the empty sponsor slot on one line too', async () => {
    const html = await renderBanner();
    expect(html).toMatch(/<span class="min-w-0 truncate-ink">/);
  });

  it('draws one border beam around the link', async () => {
    const html = await renderBanner(TEXT_SPONSOR);
    expect(html.match(/class="sponsor-beam"/g)).toHaveLength(1);
  });

  it('marks Arabic sponsor text on an English page as Arabic, and leaves an Arabic page unmarked', async () => {
    const container = await AstroContainer.create({
      renderers: await loadRenderers([getContainerRenderer()]),
    });
    const render = async (locale: 'ar' | 'en') =>
      await container.renderToString(SponsorBanner, {
        request: new Request('http://localhost/'),
        props: { sponsor: TEXT_SPONSOR },
        locals: { locale },
      });
    const english = /<a [^>]*rel="sponsored[^>]*>/.exec(await render('en'))?.[0] ?? '';
    expect(english).toContain('lang="ar"');
    expect(english).toContain('dir="rtl"');
    const arabic = /<a [^>]*rel="sponsored[^>]*>/.exec(await render('ar'))?.[0] ?? '';
    expect(arabic).not.toContain('lang=');
  });

  it('names an image sponsor link by the image alternative text', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(SponsorBanner, {
      request: new Request('http://localhost/'),
      props: { sponsor: { name: 'Example', image: '/x.png', url: 'https://example.com' } },
      locals: {},
    });
    expect(html).toMatch(/<img[^>]*alt="Example"/);
    expect(/<a [^>]*rel="sponsored[^>]*>/.exec(html)?.[0]).not.toContain('aria-label');
  });

  it('links the empty slot to the sponsorship page with its visible words', async () => {
    const html = await renderBanner();
    const link = /<a href="\/sponsorship"[^>]*>[\s\S]*?<\/a>/.exec(html)?.[0] ?? '';
    expect(link).not.toBe('');
    expect(link).not.toContain('aria-label');
    expect(link.match(/<span[ >]/g)?.length).toBe(2);
  });

  it('names the sponsor landmark', async () => {
    expect(await renderBanner(TEXT_SPONSOR)).toMatch(/<aside[^>]*aria-label="[^"]+"/);
  });
});
