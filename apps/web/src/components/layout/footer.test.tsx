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

  it('puts the color scheme and the links behind one More menu button', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const buttons = [
      ...html.matchAll(/<button[^>]*aria-haspopup="(?:menu|dialog)"[^>]*>[\s\S]*?<\/button>/g),
    ];
    expect(buttons).toHaveLength(1);
    const button = buttons[0]?.[0] ?? '';
    expect(button).toContain('More');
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

  it('starts the menu with the color scheme as one segmented choice, then the links', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const picker =
      /<div[^>]*role="radiogroup"[^>]*aria-label="Appearance"[^>]*>([\s\S]*?)<\/div>/.exec(html);
    const radios = [
      ...(picker?.[1] ?? '').matchAll(/<button[^>]*role="radio"[^>]*>([^<]+)<\/button>/g),
    ];
    expect(radios.map((m) => m[1])).toEqual(['System', 'Light', 'Dark']);
    expect(html.indexOf('role="radiogroup"')).toBeLessThan(html.indexOf('<nav'));
    expect(html.match(/<nav[ >]/g)).toHaveLength(1);
    expect(html).not.toMatch(/\blg:(flex|hidden)\b/);
  });

  it('labels the color scheme choices with text alone, like an iOS segmented control', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html).not.toMatch(/lucide-(sun|moon)/);
  });

  it('offers the other language right after About, with a generic label', () => {
    const html = renderToStaticMarkup(
      <FooterLinkList links={footerLinks('en', [{ locale: 'ar', href: '/poems/rHUD' }])} />
    );
    expect(html).toMatch(
      /href="\/en\/about"[\s\S]*?<\/li><li><a href="\/poems\/rHUD" hreflang="ar"[^>]*><svg[\s\S]*?<\/svg><span>Switch language<\/span><\/a>/i
    );
    const ar = renderToStaticMarkup(
      <FooterLinkList links={footerLinks('ar', [{ locale: 'en', href: '/en/poems/rHUD' }])} />
    );
    expect(ar).toContain('<span>تغيير اللغة</span>');
  });

  it('hides Cookie settings until the visit is known to need consent', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html).not.toContain('Cookie settings');
    const source = readFileSync(fileURLToPath(new URL('./footer.tsx', import.meta.url)), 'utf8');
    expect(source).toContain('setIsConsentRequired(readConsentRequired() === true)');
  });

  it('offers no language when the page has no translation', () => {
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

  it('points the menu button chevron up, the way the menu opens', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html.match(/lucide-chevron-up\b/g)?.length).toBe(1);
    expect(html).not.toContain('lucide-chevron-down');
  });

  it('puts the random poem link at the start and the menu at the end', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html.indexOf('href="/en/poems/random"')).toBeLessThan(html.indexOf('<button'));
  });

  it('opens the menu above its button, at the end, in the page direction', () => {
    const source = readFileSync(fileURLToPath(new URL('./footer.tsx', import.meta.url)), 'utf8');
    expect(source).toMatch(/<ToggleGroup\.Root\s[^>]*dir=\{LOCALES\[locale\]\.dir\}/);
    expect(source).toMatch(/<PopoverContent\s+(inline\s+)?(arrow\s+)?side="top"\s+align="end"/);
  });

  it('groups the links into social links, site pages, and legal pages, with a divider between groups', () => {
    const html = renderToStaticMarkup(
      <FooterLinkList links={footerLinks('en', [{ locale: 'ar', href: '/poems/rHUD' }])} />
    );
    const groups = [...html.matchAll(/<ul([^>]*)>([\s\S]*?)<\/ul>/g)].map((m) => ({
      divider: (m[1] ?? '').includes('border-t'),
      names: [...(m[2] ?? '').matchAll(/<span>([^<]+)<\/span>/g)].map((n) => n[1]),
    }));
    expect(groups.map((group) => group.names)).toEqual([
      ['X', 'Telegram', 'GitHub'],
      ['About', 'Switch language', 'Sponsorship', 'Developers'],
      ['Privacy', 'Terms'],
    ]);
    expect(groups.map((group) => group.divider)).toEqual([false, true, true]);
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

  it('points the menu at its button with an arrow', () => {
    const source = readFileSync(fileURLToPath(new URL('./footer.tsx', import.meta.url)), 'utf8');
    expect(source).toMatch(/<PopoverContent[^>]*\barrow\b/);
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html).toContain('data-slot="popover-arrow"');
  });
});
