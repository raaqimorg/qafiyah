import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { inputVariants } from '@/components/ui/input';

const SRC = join(import.meta.dirname, '..');
const read = (file: string): string => readFileSync(join(SRC, file), 'utf8');
const css = read('styles/globals.css');

describe('sponsorship charts and plans in forced colors', () => {
  it('keeps the bars and the best-value plan visible', () => {
    const stats = read('components/prose/sponsorship/stats-panel.astro');
    expect(stats.match(/forced-colors:bg-system-text/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(read('components/prose/sponsorship/package-list.astro')).toContain(
      'forced-colors:border-2'
    );
  });

  it('draws the muted bars at 3:1 against the panel', () => {
    expect(css).toContain(
      '--color-brand-muted: color-mix(in oklab, var(--brand) 65%, transparent);'
    );
  });
});

describe('readable small text', () => {
  it('sets the search error and the copy failure at micro or larger', () => {
    expect(read('components/ui-extended/search-input.tsx')).not.toMatch(/error: '[^']*text-xxs/);
    expect(read('components/poem/poem-toolbar.tsx')).not.toContain('text-xxs');
  });
});

describe('component details', () => {
  it('gives the list card titles a color transition, not a transition of everything', () => {
    expect(read('components/ui-extended/list-card.tsx')).toContain(
      'transition-colors duration-base'
    );
  });

  it('lets the poet share icon keep its button size', () => {
    expect(read('pages/poets/[slug].astro')).not.toContain('[&_svg]:size-6');
  });

  it('underlines the poet name when its whole card is hovered', () => {
    expect(read('components/search/result-cards.tsx')).toContain('group-hover:underline');
  });

  it('presses the select trigger and each option with the shared pressed fill', () => {
    expect(read('components/ui-extended/select.tsx')).toContain('active:bg-surface-pressed');
    expect(read('components/ui/command.tsx')).toContain('active:bg-surface-pressed');
  });

  it('marks an invalid input from aria-invalid in the input variants', () => {
    expect(inputVariants({ variant: 'underline' })).toContain('aria-invalid:border-danger');
    expect(read('components/ui-extended/search-input.tsx')).not.toContain(
      'border-danger focus-visible:border-danger'
    );
  });

  it('outlines the empty sponsor slot as a control', () => {
    const banner = read('components/layout/sponsor-banner.astro');
    expect(banner).toContain("cardVariants({ variant: 'boxed' })");
    expect(banner).toContain('border-dashed');
    expect(banner).not.toContain('text-micro text-text-subtle');
  });

  it('points each disclosure chevron the way its panel opens, and turns it when open', () => {
    expect(read('components/search/filters.tsx')).not.toContain('ChevronUp');
    expect(read('components/layout/footer.astro')).not.toContain('ChevronDown');
    expect(
      read('components/layout/footer.astro').match(/group-aria-expanded:rotate-180/g)
    ).toHaveLength(1);
  });

  it('draws the copy icon at one size', () => {
    expect(read('components/feelings/feeling-verse-card.tsx')).not.toMatch(
      /icon=\{Copy\}\s*size="sm"/
    );
  });
});

describe('layout tokens', () => {
  it('steps the page gutter at xs, like the poem gutter', () => {
    const xs = css.slice(css.indexOf('@media (width >= theme(--breakpoint-xs))'));
    expect(xs.slice(0, xs.indexOf('}'))).toContain('--gutter: 2rem;');
  });

  it('gives dark cards and panels an edge', () => {
    const dark = css.slice(css.indexOf('.dark {'));
    expect(/--border: (#[0-9a-f]{6});/.exec(dark)?.[1]).toBe('#403c39');
  });
});
