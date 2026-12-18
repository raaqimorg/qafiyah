import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import ConsentBanner from './consent-banner.astro';

async function render(locale: 'ar' | 'en'): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(ConsentBanner, {
    request: new Request('http://localhost/'),
    locals: locale === 'ar' ? {} : { locale },
  });
}

describe('ConsentBanner', () => {
  it('starts hidden, so only visits that need consent see it', async () => {
    expect(await render('en')).toMatch(/^<section id="consent-banner" hidden aria-label="[^"]+"/);
  });

  it('links the privacy policy in the page language', async () => {
    expect(await render('en')).toContain('href="/en/privacy"');
    expect(await render('ar')).toContain('href="/privacy"');
  });

  it('puts Allow first in the reading direction', async () => {
    const choices = async (locale: 'ar' | 'en') =>
      [...(await render(locale)).matchAll(/data-consent-choice="(\w+)"/g)].map((m) => m[1]);
    expect(await choices('en')).toEqual(['denied', 'granted']);
    expect(await choices('ar')).toEqual(['granted', 'denied']);
  });
});
