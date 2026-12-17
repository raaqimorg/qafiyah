import { describe, expect, it, vi } from 'vitest';

import { isListOutOfView, scrollToList } from './list-scroll';

function fakeList(top: number) {
  return {
    getBoundingClientRect: () => ({ top }),
    scrollIntoView: vi.fn(),
    focus: vi.fn(),
  };
}

describe('scrollToList', () => {
  it('brings the start of the list into view and moves focus there without a second scroll', () => {
    const list = fakeList(900);
    scrollToList(list as unknown as HTMLElement);
    expect(list.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(list.focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});

describe('isListOutOfView', () => {
  it('scrolls when the list starts above the screen or below its lower part', () => {
    expect(isListOutOfView(fakeList(-10) as unknown as HTMLElement, 800)).toBe(true);
    expect(isListOutOfView(fakeList(760) as unknown as HTMLElement, 800)).toBe(true);
  });

  it('leaves the page alone when the list start is already on screen', () => {
    expect(isListOutOfView(fakeList(300) as unknown as HTMLElement, 800)).toBe(false);
  });
});
