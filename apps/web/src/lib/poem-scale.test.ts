import { describe, expect, it } from 'vitest';

import { POEM_SCALE, stepScale } from './poem-scale';

describe('stepScale', () => {
  it('moves one step up or down from the default', () => {
    expect(stepScale(1, 1, POEM_SCALE.font)).toBe(1.1);
    expect(stepScale(1, -1, POEM_SCALE.spacing)).toBe(0.8);
  });

  it('rounds away floating-point noise after several steps', () => {
    expect(stepScale(stepScale(1, 1, POEM_SCALE.font), 1, POEM_SCALE.font)).toBe(1.2);
  });

  it('stops at the limits of the range', () => {
    expect(stepScale(POEM_SCALE.font.max, 1, POEM_SCALE.font)).toBe(POEM_SCALE.font.max);
    expect(stepScale(POEM_SCALE.spacing.min, -1, POEM_SCALE.spacing)).toBe(POEM_SCALE.spacing.min);
  });
});

describe('POEM_SCALE', () => {
  it('has one spacing floor for verses and their halves', () => {
    expect(Object.keys(POEM_SCALE.spacing)).toEqual(['initial', 'min', 'max', 'step']);
  });
});
