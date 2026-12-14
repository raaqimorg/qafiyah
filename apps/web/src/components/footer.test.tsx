import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Footer } from './footer';

describe('Footer', () => {
  it('links the developers page at every width', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const link = /<a[^>]*href="\/en\/developers"[^>]*>/.exec(html)?.[0] ?? '';
    expect(link).not.toBe('');
    expect(link).not.toMatch(/class="[^"]*\bhidden\b/);
  });

  it.each(['privacy', 'terms'])('links the %s page in the menu and the row', (page) => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html.match(new RegExp(`href="/en/${page}"`, 'g'))).toHaveLength(2);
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
    const panelId = /aria-controls="([^"]+)"/.exec(button)?.[1] ?? '';
    const panel = new RegExp(`<ul[^>]*id="${panelId}"[^>]*>[\\s\\S]*?</ul>`).exec(html)?.[0] ?? '';
    expect(panel).toContain('href="/en/developers"');
    expect(panel).toMatch(/^<ul[^>]*\bhidden\b/);
  });

  it('raises the menu with the shared raised shadow', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const panel = /<ul[^>]*id="[^"]+"[^>]*>/.exec(html)?.[0] ?? '';
    expect(panel).toContain('shadow-raised');
    expect(panel).not.toContain('shadow-md');
  });

  it('opens the menu upward, above the button', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const panel = /<ul[^>]*id="[^"]+"[^>]*>/.exec(html)?.[0] ?? '';
    expect(panel).toMatch(/\bbottom-full\b/);
    expect(panel).toMatch(/\babsolute\b/);
  });

  it('shows the inline links row only from lg, where all seven links fit on one line', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const navs = [...html.matchAll(/<nav[^>]*>/g)].map((match) => match[0]);
    expect(navs[0]).toMatch(/\blg:hidden\b/);
    expect(navs[1]).toMatch(/\bhidden\b[^"]*\blg:flex\b/);
  });

  it('keeps the random poem link outside the menu', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const panel = /<ul[^>]*id="[^"]+"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
    expect(panel).not.toContain('/poems/random');
    expect(html).toContain('/en/poems/random');
  });
});
