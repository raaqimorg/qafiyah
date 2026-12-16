import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { cardVariants } from './card';

describe('cardVariants', () => {
  it('pulls a row card 8 px past its column and pads it back, so row text sits on the column edge', () => {
    const row = cardVariants({ variant: 'row' }).split(' ');
    expect(row).toEqual(expect.arrayContaining(['-mx-2', 'px-2', 'border-b', 'border-border']));
  });

  it('gives an interactive card a hover fill, a press fill, and the focus ring', () => {
    const live = cardVariants({ variant: 'row', interactive: true }).split(' ');
    expect(live).toEqual(
      expect.arrayContaining(['hover:bg-surface-hover', 'active:bg-surface-pressed', 'focus-ring'])
    );
    expect(cardVariants({ variant: 'row' })).not.toContain('active:');
  });

  it('gives a pointer-only card the hover and press fills but no focus ring, since the card itself takes no focus', () => {
    const pointer = cardVariants({ variant: 'row', interactive: 'pointer' }).split(' ');
    expect(pointer).toEqual(
      expect.arrayContaining([
        'cursor-pointer',
        'hover:bg-surface-hover',
        'active:bg-surface-pressed',
      ])
    );
    expect(pointer).not.toContain('focus-ring');
  });

  it('outlines a boxed card with the strong border and one radius', () => {
    const boxed = cardVariants({ variant: 'boxed' }).split(' ');
    expect(boxed).toEqual(expect.arrayContaining(['rounded-md', 'border', 'border-border-strong']));
  });

  it('floats a popover on its shadow alone, with a hairline only in dark mode where a shadow does not show', () => {
    const popover = cardVariants({ variant: 'popover' }).split(' ');
    expect(popover).toEqual(
      expect.arrayContaining([
        'rounded-md',
        'bg-surface-raised',
        'shadow-overlay',
        'dark:border',
        'dark:border-border',
      ])
    );
    expect(popover).not.toContain('border');
  });

  it('draws a panel on the raised surface with the large radius', () => {
    const panel = cardVariants({ variant: 'panel' }).split(' ');
    expect(panel).toEqual(expect.arrayContaining(['rounded-lg', 'bg-surface-raised']));
  });

  it('gives every modal dialog one raised surface over the dimmed page', () => {
    const dialog = cardVariants({ variant: 'dialog' }).split(' ');
    expect(dialog).toEqual(
      expect.arrayContaining([
        'bg-surface-raised',
        'text-text',
        'shadow-overlay',
        'backdrop:bg-overlay',
      ])
    );
    const read = (path: string) =>
      readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
    expect(read('../share.tsx')).toContain("cardVariants({ variant: 'dialog' })");
    expect(read('../../pages/account/index.astro')).toContain(
      "cardVariants({ variant: 'dialog' })"
    );
  });
});
