import { describe, expect, it } from 'vitest';

import { avatarVariants } from './avatar';

describe('avatarVariants', () => {
  it('draws one round avatar surface that centers the initial and covers it with a photo', () => {
    const classes = avatarVariants({ size: 'sm' }).split(' ');
    for (const part of [
      'rounded-full',
      'bg-surface-pressed',
      'bg-cover',
      'items-center',
      'justify-center',
    ]) {
      expect(classes).toContain(part);
    }
  });

  it('comes in the three sizes the nav and the account page use', () => {
    expect(avatarVariants({ size: 'sm' })).toContain('size-5');
    expect(avatarVariants({ size: 'fill' })).toContain('size-full');
    expect(avatarVariants({ size: 'lg' })).toContain('size-12');
  });

  it('sets no line height of its own, so the type token decides it', () => {
    expect(avatarVariants({ size: 'sm' })).not.toMatch(/leading-/);
  });

  it('does not clip its box, so a link drawn as an avatar can reach past it to a 44 px hit area', () => {
    for (const size of ['sm', 'fill', 'lg'] as const) {
      expect(avatarVariants({ size })).not.toContain('overflow-hidden');
    }
  });
});
