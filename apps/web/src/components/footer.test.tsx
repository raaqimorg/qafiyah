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
    const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
    const classes = [...nav.matchAll(/<a [^>]*class="([^"]*)"/g)].map((m) => m[1]);
    expect(classes).toHaveLength(5);
    for (const c of classes) expect(c).toContain('min-h-control-md');
    expect(new Set(classes.map((c) => c?.replaceAll(/-ms-2|sm:-ms-3/g, '').trim())).size).toBe(1);
  });
});
