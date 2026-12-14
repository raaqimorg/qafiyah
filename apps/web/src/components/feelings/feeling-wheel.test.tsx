import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { buildFeelingTree } from '@/lib/feelings/feeling-tree';

import { FeelingWheel } from './feeling-wheel';

const TREE = buildFeelingTree([
  { slug: 'alhuzn', name: 'الحزن', verseCount: 3 },
  { slug: 'alwahsha', name: 'الوحشة', verseCount: 3, parentSlug: 'alhuzn' },
  { slug: 'alsurur', name: 'السرور', verseCount: 2 },
]);

describe('FeelingWheel', () => {
  it('links every feeling to its page and the trunk to the wheel', () => {
    const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[]} locale="ar" />);
    expect(html).toContain('href="/feelings/alhuzn"');
    expect(html).toContain('href="/feelings/alsurur"');
    expect(html).toContain('href="/feelings"');
  });

  it('puts the trunk link before the feeling links, so focus starts at the top of the tree', () => {
    const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[]} locale="ar" />);
    const trunk = html.indexOf('href="/feelings"');
    expect(trunk).toBeGreaterThan(-1);
    expect(trunk).toBeLessThan(html.indexOf('href="/feelings/alhuzn"'));
    expect(trunk).toBeLessThan(html.indexOf('href="/feelings/alsurur"'));
  });

  it('marks the chosen feeling as the current page', () => {
    const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[0, 0]} locale="ar" />);
    expect(html).toContain('href="/feelings/alwahsha" aria-current="page"');
    expect(html).not.toContain('href="/feelings/alhuzn" aria-current="page"');
  });

  it('draws sibling feelings in the subtle text color, not a faded opacity', () => {
    const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[1]} locale="ar" />);
    const sibling =
      /<a[^>]*href="\/feelings\/alhuzn"[^>]*>[\s\S]*?(<text[^>]*>)/.exec(html)?.[1] ?? '';
    expect(sibling).toContain('fill-text-subtle');
    expect(sibling).not.toMatch(/opacity-\d/);
  });

  it('gives every feeling link a hit area that also draws its focus ring', () => {
    const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[]} locale="ar" />);
    const links = [...html.matchAll(/<a[^>]*href="\/feelings\/[^"]+"[^>]*>([\s\S]*?)<\/a>/g)];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link[1]).toMatch(/<rect[^>]*height="\d/);
    expect(html).not.toContain('focus-visible:[&amp;&gt;text]:underline');
  });
});
