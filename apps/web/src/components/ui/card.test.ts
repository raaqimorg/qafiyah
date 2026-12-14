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

  it('outlines a boxed card with the strong border and one radius', () => {
    const boxed = cardVariants({ variant: 'boxed' }).split(' ');
    expect(boxed).toEqual(expect.arrayContaining(['rounded-md', 'border', 'border-border-strong']));
  });

  it('floats a popover on the raised surface with the raised shadow', () => {
    const popover = cardVariants({ variant: 'popover' }).split(' ');
    expect(popover).toEqual(
      expect.arrayContaining(['rounded-md', 'border', 'bg-surface-raised', 'shadow-raised'])
    );
  });

  it('draws a panel on the raised surface with the large radius', () => {
    const panel = cardVariants({ variant: 'panel' }).split(' ');
    expect(panel).toEqual(expect.arrayContaining(['rounded-lg', 'bg-surface-raised']));
  });
});
