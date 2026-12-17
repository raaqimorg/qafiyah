import { describe, expect, it } from 'vitest';

import { derivePreviousNextPoems } from './previous-next-poems';

describe('derivePreviousNextPoems', () => {
  it('links both directions when the poem has a previous and a next poem', () => {
    const view = derivePreviousNextPoems({
      previousPoem: { title: 'قصيدة سابقة', slug: 'UmlG' },
      nextPoem: { title: 'قصيدة تالية', slug: 'SOeo' },
    });
    expect(view.previousHref).toBe('/poems/UmlG');
    expect(view.nextHref).toBe('/poems/SOeo');
    expect(view.isEmpty).toBe(false);
  });

  it('leaves previousHref undefined on the first poem (no previous poem)', () => {
    const view = derivePreviousNextPoems({
      nextPoem: { title: 'قصيدة تالية', slug: 'SOeo' },
    });
    expect(view.previousHref).toBeUndefined();
    expect(view.nextHref).toBe('/poems/SOeo');
    expect(view.isEmpty).toBe(false);
  });

  it('leaves nextHref undefined on the last poem (no next poem)', () => {
    const view = derivePreviousNextPoems({
      previousPoem: { title: 'قصيدة سابقة', slug: 'UmlG' },
    });
    expect(view.nextHref).toBeUndefined();
    expect(view.previousHref).toBe('/poems/UmlG');
    expect(view.isEmpty).toBe(false);
  });

  it('hides entirely when the poet has only one poem', () => {
    const view = derivePreviousNextPoems({});
    expect(view.previousHref).toBeUndefined();
    expect(view.nextHref).toBeUndefined();
    expect(view.isEmpty).toBe(true);
  });
});
