import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FooterLinkList, footerLinks } from './footer-links';

describe('FooterLinkList', () => {
  it('lists every footer link in the menu', () => {
    const html = renderToStaticMarkup(<FooterLinkList links={footerLinks('en')} />);
    expect(html).toContain('href="/en/developers"');
    expect(html).toContain('href="/en/privacy"');
    expect(html).toContain('href="/en/terms"');
    expect(html).not.toContain('/poems/random');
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

  it('tags each link with its group, for the menu click event', () => {
    const html = renderToStaticMarkup(<FooterLinkList links={footerLinks('en')} />);
    expect(html).toMatch(/href="https:\/\/x\.com\/qafiyahx"[^>]*data-link-group="social"/);
    expect(html).toMatch(/href="\/en\/terms"[^>]*data-link-group="legal"/);
  });
});
