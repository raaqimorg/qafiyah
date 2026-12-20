import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getContainerRenderer } from '@astrojs/react/container-renderer';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { describe, expect, it } from 'vitest';

import Footer from './footer.astro';

import type { OtherLocale } from '@/lib/i18n/alternates';

async function renderFooter(locales: readonly OtherLocale[] = []): Promise<string> {
  const container = await AstroContainer.create({
    renderers: await loadRenderers([getContainerRenderer()]),
  });
  return await container.renderToString(Footer, {
    request: new Request('http://localhost/en/about'),
    props: { locales },
    locals: { locale: 'en' },
  });
}

const source = readFileSync(fileURLToPath(new URL('./footer.astro', import.meta.url)), 'utf8');

describe('Footer', () => {
  it('names its navigation landmark', async () => {
    expect(await renderFooter()).toMatch(/<nav[^>]*aria-label="[^"]+"/);
  });

  it('puts the color scheme and the links behind one More button that opens a native popover', async () => {
    const html = await renderFooter();
    const buttons = [
      ...html.matchAll(/<button[^>]*aria-haspopup="dialog"[^>]*>[\s\S]*?<\/button>/g),
    ];
    expect(buttons).toHaveLength(1);
    const button = buttons[0]?.[0] ?? '';
    expect(button).toContain('More');
    expect(button).toContain('aria-expanded="false"');
    expect(button).toContain('popovertarget="footer-menu"');
    expect(html).toMatch(/<div[^>]*id="footer-menu"[^>]*popover[^>]*role="dialog"/);
  });

  it('places the menu above its button, at the end, with Floating UI', () => {
    expect(source).toContain("placement: 'top-end'");
    expect(source).toContain("from '@floating-ui/dom'");
  });

  it('prints every link, the other language included, in the server HTML while the menu is closed', async () => {
    const html = await renderFooter([{ locale: 'ar', href: '/poems/rHUD' }]);
    for (const path of [
      '/en/about',
      '/en/sponsorship',
      '/en/developers',
      '/en/privacy',
      '/en/terms',
    ]) {
      expect(html).toContain(`href="${path}"`);
    }
    expect(html).toMatch(/<a href="\/poems\/rHUD" hreflang="ar"/i);
  });

  it('starts the menu with the color scheme as native radios, then the links', async () => {
    const html = await renderFooter();
    const picker =
      /<div[^>]*role="radiogroup"[^>]*aria-label="Appearance"[^>]*>([\s\S]*?)<\/div>/.exec(html);
    const radios = [
      ...(picker?.[1] ?? '').matchAll(
        /<input type="radio" name="color-scheme" value="(\w+)"[^>]*>\s*([^<]+?)\s*<\/label>/g
      ),
    ];
    expect(radios.map((m) => [m[1], m[2]])).toEqual([
      ['system', 'System'],
      ['light', 'Light'],
      ['dark', 'Dark'],
    ]);
    expect(html.indexOf('role="radiogroup"')).toBeLessThan(html.indexOf('<nav'));
    expect(html.match(/<nav[ >]/g)).toHaveLength(1);
  });

  it('labels the color scheme choices with text alone, like an iOS segmented control', async () => {
    expect(await renderFooter()).not.toMatch(/lucide-(sun|moon)/);
  });

  it('hides Cookie settings until the visit is known to need consent', async () => {
    const html = await renderFooter();
    expect(html).toMatch(
      /<button type="button" hidden data-cookie-settings[^>]*>[\s\S]*?Cookie settings/
    );
    expect(source).toContain('cookieSettings.hidden = readConsentRequired() !== true');
  });

  it('points the menu button chevron up, the way the menu opens', async () => {
    const html = await renderFooter();
    expect(html.match(/lucide-chevron-up\b/g)?.length).toBe(1);
    expect(html).not.toContain('lucide-chevron-down');
  });

  it('puts the random poem link at the start and the menu at the end', async () => {
    const html = await renderFooter();
    expect(html.indexOf('href="/en/poems/random"')).toBeLessThan(html.indexOf('<button'));
  });

  it('points the menu at its button with an arrow', async () => {
    expect(await renderFooter()).toContain('data-slot="popover-arrow"');
  });

  it('returns focus to the button when the menu closes from inside, and not after a click elsewhere', () => {
    expect(source).toContain('if (hadFocus && !interactedOutside) trigger.focus();');
  });

  it('hides the menu until its first placement, so it never paints at the corner of the screen', () => {
    expect(source).toMatch(/newState === 'open'[\s\S]*menu\.style\.visibility = 'hidden'/);
  });

  it('tracks the open state from the toggle event, since :popover-open throws in browsers without popovers', () => {
    expect(source).not.toContain(':popover-open');
  });
});
