import { describe, expect, it } from 'vitest';

import { deriveAdjacentPoems } from './adjacent-poems';

describe('deriveAdjacentPoems', () => {
  it('links both directions when the poem has a previous and a next poem', () => {
    const view = deriveAdjacentPoems({
      previousPoem: { title: 'قصيدة سابقة', slug: 'UmlG' },
      nextPoem: { title: 'قصيدة تالية', slug: 'SOeo' },
    });
    expect(view.previousHref).toBe('/poems/UmlG');
    expect(view.nextHref).toBe('/poems/SOeo');
    expect(view.hidden).toBe(false);
  });

  it('leaves previousHref undefined on the first poem (no previous poem)', () => {
    const view = deriveAdjacentPoems({
      nextPoem: { title: 'قصيدة تالية', slug: 'SOeo' },
    });
    expect(view.previousHref).toBeUndefined();
    expect(view.nextHref).toBe('/poems/SOeo');
    expect(view.hidden).toBe(false);
  });

  it('leaves nextHref undefined on the last poem (no next poem)', () => {
    const view = deriveAdjacentPoems({
      previousPoem: { title: 'قصيدة سابقة', slug: 'UmlG' },
    });
    expect(view.nextHref).toBeUndefined();
    expect(view.previousHref).toBe('/poems/UmlG');
    expect(view.hidden).toBe(false);
  });

  it('hides entirely when the poet has only one poem', () => {
    const view = deriveAdjacentPoems({});
    expect(view.previousHref).toBeUndefined();
    expect(view.nextHref).toBeUndefined();
    expect(view.hidden).toBe(true);
  });
});
