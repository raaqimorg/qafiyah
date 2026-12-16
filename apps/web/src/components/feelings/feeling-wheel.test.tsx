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

  it('draws both trunk links from the nav link recipe', () => {
    const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[]} locale="ar" />);
    const trunks = [...html.matchAll(/<a href="\/feelings"[^>]*class="([^"]*)"/g)]
      .map((m) => m[1] ?? '')
      .filter((classes) => classes.includes('text-caption'));
    expect(trunks).toHaveLength(2);
    for (const classes of trunks) {
      expect(classes).toContain('min-w-control-md');
      expect(classes).toContain('duration-fast');
    }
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

  it('gives every feeling link of the wide tree a hit area that also draws its focus ring', () => {
    const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[]} locale="ar" />);
    const wide = html.slice(0, html.indexOf('id="feeling-frame-narrow"'));
    const links = [...wide.matchAll(/<a[^>]*href="\/feelings\/[^"]+"[^>]*>([\s\S]*?)<\/a>/g)];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link[1]).toMatch(/<rect[^>]*height="\d/);
    expect(html).not.toContain('focus-visible:[&amp;&gt;text]:underline');
  });

  it('shows touch screens the column tree with its 44 px rows, and keeps the wide tree for a mouse on a wide screen', () => {
    const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[]} locale="ar" />);
    const frame = (id: string) =>
      new RegExp(`id="${id}"[^>]*class="([^"]*)"`).exec(html)?.[1] ?? '';
    expect(frame('feeling-frame-wide').split(' ')).toEqual(
      expect.arrayContaining(['hidden', '@min-feeling-wide:pointer-fine:block'])
    );
    expect(frame('feeling-frame-narrow').split(' ')).toContain(
      '@min-feeling-wide:pointer-fine:hidden'
    );
  });

  describe('on a narrow screen', () => {
    const narrowOf = (path: readonly number[]): string => {
      const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={path} locale="ar" />);
      return html.slice(html.indexOf('id="feeling-frame-narrow"'));
    };
    const linkTo = (html: string, slug: string): string =>
      new RegExp(`<a[^>]*href="/feelings/${slug}"[^>]*>`).exec(html)?.[0] ?? '';

    it('draws each feeling as a text link at the 16 px label size, not a scaled SVG label', () => {
      const html = narrowOf([0]);
      expect(html).not.toContain('<text');
      expect(linkTo(html, 'alhuzn')).toContain('text-label');
      expect(linkTo(html, 'alwahsha')).toContain('text-label');
    });

    it('gives each feeling link a full 44 px row to tap', () => {
      const html = narrowOf([0]);
      expect(linkTo(html, 'alhuzn')).toContain('h-control-md');
      expect(linkTo(html, 'alwahsha')).toContain('h-control-md');
    });

    it('keeps the label padding small, so a long word has room in a narrow column at large text sizes', () => {
      const classes = (/class="([^"]*)"/.exec(linkTo(narrowOf([0]), 'alhuzn'))?.[1] ?? '').split(
        ' '
      );
      expect(classes).toContain('px-0.5');
      expect(classes).not.toContain('px-1');
    });

    it('shows a sub-feeling only under the chosen feeling', () => {
      expect(narrowOf([]).includes('/feelings/alwahsha')).toBe(false);
      expect(narrowOf([0]).includes('/feelings/alwahsha')).toBe(true);
    });

    it('marks the chosen feeling as the current page and draws its branch', () => {
      const html = narrowOf([0, 0]);
      expect(linkTo(html, 'alwahsha')).toContain('aria-current="page"');
      expect(html).toMatch(/<path[^>]*id="feeling-narrow-edge-0-0"/);
    });

    it('writes the chosen feeling in body text on its tint, so it reaches 4.5:1', () => {
      const link = linkTo(narrowOf([0, 0]), 'alwahsha');
      expect(link).toContain('bg-brand-soft');
      expect(link).toContain('text-text');
      expect(link).not.toContain('text-brand');
    });

    it('places each column with logical insets, so Arabic mirrors without its own layout', () => {
      const link = linkTo(narrowOf([0]), 'alwahsha');
      expect(link).toContain('inset-inline-start:38%');
      expect(link).not.toMatch(/[;"]left:|[;"]right:/);
    });
  });

  describe('on a very small screen', () => {
    const stackedOf = (path: readonly number[]): string => {
      const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={path} locale="ar" />);
      const start = html.indexOf('id="feeling-frame-stacked"');
      return html.slice(start, html.indexOf('</nav>', start));
    };
    const frameClasses = (id: string): string[] => {
      const html = renderToStaticMarkup(<FeelingWheel tree={TREE} path={[]} locale="ar" />);
      return (new RegExp(`id="${id}"[^>]*class="([^"]*)"`).exec(html)?.[1] ?? '').split(' ');
    };

    it('stacks the feelings in one list and hands over to the column tree when there is room', () => {
      expect(frameClasses('feeling-frame-stacked')).toContain('@min-feeling-columns:hidden');
      expect(frameClasses('feeling-frame-narrow')).toEqual(
        expect.arrayContaining(['hidden', '@min-feeling-columns:block'])
      );
    });

    it('nests a sub-feeling inside the item of the chosen feeling only', () => {
      expect(stackedOf([])).not.toContain('/feelings/alwahsha');
      expect(stackedOf([0])).toMatch(
        /<li>[^]*?href="\/feelings\/alhuzn"[^]*?<ul[^>]*>[^]*?href="\/feelings\/alwahsha"[^]*?<\/ul><\/li>/
      );
    });

    it('marks the chosen feeling as the current page on its tint', () => {
      const link = /<a[^>]*href="\/feelings\/alwahsha"[^>]*>/.exec(stackedOf([0, 0]))?.[0] ?? '';
      expect(link).toContain('aria-current="page"');
      expect(link).toContain('bg-brand-soft');
    });

    it('fills only the current feeling, and writes its parent in full text with no fill', () => {
      const parent = /<a[^>]*href="\/feelings\/alhuzn"[^>]*>/.exec(stackedOf([0, 0]))?.[0] ?? '';
      expect(parent).not.toContain('bg-brand-soft');
      expect(parent.split(/[ "]/)).toContain('text-text');
    });

    it('gives each feeling a 44 px row that can grow when a name wraps', () => {
      const link = /<a[^>]*href="\/feelings\/alhuzn"[^>]*>/.exec(stackedOf([]))?.[0] ?? '';
      const classes = /class="([^"]*)"/.exec(link)?.[1]?.split(' ') ?? [];
      expect(classes).toContain('min-h-control-md');
      expect(classes).not.toContain('absolute');
    });
  });
});
