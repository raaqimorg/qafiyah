import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Footer, FooterLinkList, footerLinks } from './footer';

describe('Footer', () => {
  it('links the developers page at every width', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const link = /<a[^>]*href="\/en\/developers"[^>]*>/.exec(html)?.[0] ?? '';
    expect(link).not.toBe('');
    expect(link).not.toMatch(/class="[^"]*\bhidden\b/);
  });

  it('names its navigation landmark', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html).toMatch(/<nav[^>]*aria-label="[^"]+"/);
  });

  it('builds every footer link from the nav link variant', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const start = html.lastIndexOf('<nav');
    const nav = html.slice(start, html.indexOf('</nav>', start));
    const classes = [...nav.matchAll(/<a [^>]*class="([^"]*)"/g)].map((m) => m[1]);
    expect(classes).toHaveLength(7);
    for (const c of classes) expect(c).toContain('min-h-control-md');
    expect(new Set(classes.map((c) => c?.replaceAll(/-ms-2|lg:-ms-3/g, '').trim())).size).toBe(1);
  });

  it('puts the links behind a Links menu button on phones', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const button = /<button[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0] ?? '';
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

  it('shows the inline links row only from lg, where all seven links fit on one line', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const navs = [...html.matchAll(/<nav[^>]*>/g)].map((match) => match[0]);
    expect(navs[0]).toMatch(/\blg:hidden\b/);
    expect(navs[1]).toMatch(/\bhidden\b[^"]*\blg:flex\b/);
  });

  it('puts the theme button next to the random poem link', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const afterNavs = html.slice(html.lastIndexOf('</nav>'));
    const theme = afterNavs.indexOf('aria-label="Switch the theme"');
    const random = afterNavs.indexOf('href="/en/poems/random"');
    expect(theme).toBeGreaterThan(-1);
    expect(random).toBeGreaterThan(theme);
  });

  it('shows one of the two footer landmarks at each width, so the shared name is not read twice', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const navs = [...html.matchAll(/<nav[^>]*>/g)].map((match) => match[0]);
    const labels = navs.map((nav) => /aria-label="([^"]+)"/.exec(nav)?.[1]);
    expect(labels[0]).toBeDefined();
    expect(labels[0]).toBe(labels[1]);
    expect(navs[0]).toMatch(/class="[^"]*\blg:hidden\b/);
    expect(navs[0]).not.toMatch(/class="[^"]*(?<![:-])\bhidden\b/);
    expect(navs[1]).toMatch(/class="hidden [^"]*\blg:flex\b/);
  });
});
