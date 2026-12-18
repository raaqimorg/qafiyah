import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import AccountControl from './account-control.astro';

async function render(compact: boolean): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(AccountControl, {
    request: new Request('http://localhost/en/about'),
    props: { compact },
    locals: { locale: 'en' },
  });
}

const source = readFileSync(
  fileURLToPath(new URL('./account-control.astro', import.meta.url)),
  'utf8'
);

describe('AccountControl', () => {
  it('stays hidden until the page knows a user is signed in', async () => {
    for (const compact of [false, true]) {
      expect(await render(compact)).toMatch(/^<span class="hidden [^"]*in-data-user:inline-flex/);
    }
  });

  it('draws the signed-in link and the loading placeholder, and lets the page state pick one', async () => {
    for (const compact of [false, true]) {
      const html = await render(compact);
      expect(html).toContain('in-data-[user=signed-in]:inline-flex');
      expect(html).toContain('in-data-[user=loading]:inline-flex');
      expect(html).toContain('href="/en/account"');
    }
  });

  it('draws the avatar or the initial from the page variables that user-init sets', async () => {
    expect(await render(false)).toContain(
      'bg-(image:--user-avatar) before:content-(--user-initial)'
    );
    expect(source).toContain('showUser(document.documentElement, result.user)');
  });

  it('draws the desktop account link with the nav link recipe, like its neighbours', () => {
    expect(source).toContain("textLinkVariants({ variant: 'nav' })");
  });

  it('gives the phone avatar link a 44 px hit area around its 20 px and 24 px circles', () => {
    expect(source).toContain("after:-inset-3 after:content-[''] xxs:after:-inset-2.5");
    expect(source).toContain('size-5 items-center justify-center xxs:size-6');
  });

  it('pads the account link like the other header links', () => {
    const nav = readFileSync(fileURLToPath(new URL('./nav.astro', import.meta.url)), 'utf8');
    const pad = /DESKTOP_LINK = cn\([^\n]*/.exec(nav)?.[0] ?? '';
    const own = /NAV_ITEM = cn\([^\n]*/.exec(source)?.[0] ?? '';
    for (const classes of [pad, own]) {
      expect(classes).toContain('px-1.5');
      expect(classes).toContain('xl:px-1');
    }
  });

  it('sizes the loading placeholder by the real label, so the nav does not move when the link replaces it', async () => {
    expect(await render(false)).toMatch(/text-transparent[^"]*lg:inline">My account<\/span>/);
  });

  it('shows the account label beside the avatar only from the lg width, and keeps it for screen readers below', async () => {
    expect(await render(false)).toContain('<span class="sr-only lg:not-sr-only">My account</span>');
    expect(source).toContain('lg:min-w-28');
  });
});
