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

  it('names its navigation landmark', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    expect(html).toMatch(/<nav[^>]*aria-label="[^"]+"/);
  });

  it('builds every footer link from the nav link variant', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const start = html.lastIndexOf('<nav');
    const nav = html.slice(start, html.indexOf('</nav>', start));
    const classes = [...nav.matchAll(/<a [^>]*class="([^"]*)"/g)].map((m) => m[1]);
    expect(classes).toHaveLength(5);
    for (const c of classes) expect(c).toContain('min-h-control-md');
    expect(new Set(classes.map((c) => c?.replaceAll(/-ms-2|sm:-ms-3/g, '').trim())).size).toBe(1);
  });

  it('folds the links behind a Links disclosure on phones', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const details = /<details[^>]*>[\s\S]*?<\/details>/.exec(html)?.[0] ?? '';
    expect(details).toMatch(/<summary[^>]*>[\s\S]*Links/);
    expect(details).toContain('href="/en/developers"');
    expect(html.slice(0, html.indexOf('<details'))).toMatch(/<nav[^>]*class="[^"]*\bsm:hidden\b/);
  });

  it('shows the inline links row only from sm', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const start = html.lastIndexOf('<nav');
    expect(html.slice(start, html.indexOf('>', start))).toMatch(/\bhidden\b[^"]*\bsm:flex\b/);
  });

  it('keeps the random poem link outside the disclosure', () => {
    const html = renderToStaticMarkup(<Footer locale="en" />);
    const details = /<details[\s\S]*?<\/details>/.exec(html)?.[0] ?? '';
    expect(details).not.toContain('/poems/random');
    expect(html).toContain('/en/poems/random');
  });
});
