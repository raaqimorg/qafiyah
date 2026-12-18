import { describe, expect, it } from 'vitest';

import { arrowPlacement } from './popover-placement';

describe('arrowPlacement', () => {
  it('hangs the arrow under a menu placed above its button, at the x Floating UI gives', () => {
    expect(arrowPlacement('top-end', { x: 170, centerOffset: 0 })).toEqual({
      left: '170px',
      top: '',
      right: '',
      bottom: '0',
      transformOrigin: '',
      transform: 'translateY(100%)',
      visibility: '',
    });
  });

  it('turns the arrow over when the menu flips below its button', () => {
    const style = arrowPlacement('bottom-end', { x: 12, centerOffset: 0 });
    expect(style.top).toBe('0');
    expect(style.transform).toBe('rotate(180deg)');
  });

  it('hides the arrow when it cannot point at the middle of the button', () => {
    expect(arrowPlacement('top-end', { x: 0, centerOffset: 4 }).visibility).toBe('hidden');
  });
});
