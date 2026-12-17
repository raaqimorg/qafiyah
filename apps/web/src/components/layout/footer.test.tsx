import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Footer, FooterLinkList, footerLinks } from './footer';

describe('Footer', () => {
  it('names its navigation landmark', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html).toMatch(/<nav[^>]*aria-label="[^"]+"/);
  });

  it('puts the links behind a Links menu button on phones', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const button =
      /<button[^>]*aria-haspopup="dialog"[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? '';
    expect(button).toContain('Links');
    expect(button).toContain('aria-expanded="false"');
    expect(button).toContain('aria-haspopup="dialog"');
  });

  it('opens the links menu as the shared popover, above and next to its button', () => {
    const source = readFileSync(fileURLToPath(new URL('./footer.tsx', import.meta.url)), 'utf8');
    expect(source).toMatch(/<PopoverContent[^>]*side="top"/);
    expect(source).not.toMatch(/bottom-full|addEventListener/);
  });

  it('lists every footer link in the menu', () => {
    const html = renderToStaticMarkup(<FooterLinkList links={footerLinks('en')} />);
    expect(html).toContain('href="/en/developers"');
    expect(html).toContain('href="/en/privacy"');
    expect(html).toContain('href="/en/terms"');
    expect(html).not.toContain('/poems/random');
  });

  it('prints every link, the other language included, in the server HTML while the menu is closed', () => {
    const html = renderToStaticMarkup(
      <Footer locale="en" locales={[{ locale: 'ar', href: '/poems/rHUD' }]} />
    );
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
    expect(html).toMatch(/data-state="closed"[^>]*class="[^"]*data-\[state=closed\]:hidden/);
  });

  it('opens the color scheme menu first and the links menu second, at every width', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const triggers = [
      ...html.matchAll(/<button[^>]*aria-haspopup="(menu|dialog)"[^>]*>([\s\S]*?)<\/button>/g),
    ];
    expect(triggers.map((m) => m[1])).toEqual(['menu', 'dialog']);
    expect(triggers[0]?.[2]).toContain('Theme');
    expect(triggers[1]?.[2]).toContain('Links');
    expect(html.match(/<nav[ >]/g)).toHaveLength(1);
    expect(html).not.toMatch(/\blg:(flex|hidden)\b/);
  });

  it('labels the color scheme menu with text alone, like the links menu', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html).not.toMatch(/lucide-(sun|moon)/);
  });

  it('lists the other language first in the links menu, named in the page language', () => {
    const html = renderToStaticMarkup(
      <FooterLinkList links={footerLinks('en', [{ locale: 'ar', href: '/poems/rHUD' }])} />
    );
    expect(html).toMatch(
      /^<div><ul[^>]*><li><a href="\/poems\/rHUD" hreflang="ar"[^>]*><svg[\s\S]*?<\/svg><span>Arabic<\/span><\/a>/i
    );
  });

  it('lists no language when the page has no translation', () => {
    const html = renderToStaticMarkup(<FooterLinkList links={footerLinks('en')} />);
    expect(html).not.toMatch(/hreflang/i);
  });

  it('lists Telegram with the other social links', () => {
    const html = renderToStaticMarkup(<FooterLinkList links={footerLinks('en')} />);
    const names = [...html.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(names.slice(0, 3)).toEqual(['X', 'Telegram', 'GitHub']);
    expect(html).toContain('href="https://t.me/qafiyahx"');
  });

  it('links the social profiles directly, with no redirect through the API', () => {
    const html = renderToStaticMarkup(<FooterLinkList links={footerLinks('en')} />);
    expect(html).toContain('href="https://x.com/qafiyahx"');
    expect(html).toContain('href="https://github.com/raaqimorg/qafiyah"');
    expect(html).not.toContain('/go/');
  });

  it('draws no new-tab arrow on menu links, and still tells screen readers they open a new tab', () => {
    const html = renderToStaticMarkup(<FooterLinkList links={footerLinks('en')} />);
    expect(html).not.toContain('lucide-arrow-up-left');
    expect(html).not.toContain('lucide-arrow-up-right');
    expect(html.match(/target="_blank"[^>]*aria-describedby=/g)?.length).toBe(3);
  });

  it('points the menu button chevrons up, the way both menus open', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html.match(/lucide-chevron-up\b/g)?.length).toBe(2);
    expect(html).not.toContain('lucide-chevron-down');
  });

  it('puts the random poem link at the start and the two menus at the end', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html.indexOf('href="/en/poems/random"')).toBeLessThan(html.indexOf('<button'));
  });

  it('opens the color scheme menu without locking the page scroll, in the page direction, with no item icons', () => {
    const source = readFileSync(fileURLToPath(new URL('./footer.tsx', import.meta.url)), 'utf8');
    expect(source).toMatch(/<DropdownMenu\s[^>]*modal=\{false\}/);
    expect(source).toMatch(/<DropdownMenu\s[^>]*dir=\{LOCALES\[locale\]\.dir\}/);
    expect(source).not.toMatch(/<DropdownMenuRadioItem[^>]*>\s*<Icon/);
    expect(source).toMatch(/<DropdownMenuContent arrow side="top" align="end"/);
    expect(source).toMatch(/<PopoverContent\s+(inline\s+)?(arrow\s+)?side="top"\s+align="end"/);
  });

  it('groups the links menu into languages, social links, site pages, and legal pages, with a divider between groups', () => {
    const html = renderToStaticMarkup(
      <FooterLinkList links={footerLinks('en', [{ locale: 'ar', href: '/poems/rHUD' }])} />
    );
    const groups = [...html.matchAll(/<ul([^>]*)>([\s\S]*?)<\/ul>/g)].map((m) => ({
      divider: (m[1] ?? '').includes('border-t'),
      names: [...(m[2] ?? '').matchAll(/<span>([^<]+)<\/span>/g)].map((n) => n[1]),
    }));
    expect(groups.map((group) => group.names)).toEqual([
      ['Arabic'],
      ['X', 'Telegram', 'GitHub'],
      ['About', 'Sponsorship', 'Developers'],
      ['Privacy', 'Terms'],
    ]);
    expect(groups.map((group) => group.divider)).toEqual([false, true, true, true]);
  });

  it('starts with the social group when the page has no translation', () => {
    const html = renderToStaticMarkup(<FooterLinkList links={footerLinks('en')} />);
    expect(html.match(/<ul/g)).toHaveLength(3);
    expect(html).toMatch(/^<div><ul class="[^"]*"><li><a href="https:\/\/x\.com\/qafiyahx"/);
  });

  it('puts an icon before every link in the links menu', () => {
    const html = renderToStaticMarkup(
      <FooterLinkList links={footerLinks('en', [{ locale: 'ar', href: '/poems/rHUD' }])} />
    );
    const anchors = [...html.matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[1] ?? '');
    expect(anchors).toHaveLength(9);
    for (const anchor of anchors) expect(anchor).toMatch(/^<svg[^>]*aria-hidden="true"/);
  });

  it('points both footer menus at their button with an arrow', () => {
    const source = readFileSync(fileURLToPath(new URL('./footer.tsx', import.meta.url)), 'utf8');
    expect(source).toMatch(/<DropdownMenuContent[^>]*\barrow\b/);
    expect(source).toMatch(/<PopoverContent[^>]*\barrow\b/);
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html).toContain('data-slot="popover-arrow"');
  });
});
