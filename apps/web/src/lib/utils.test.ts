import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { cn } from './utils';

describe('cn', () => {
  it('returns a single class unchanged', () => {
    expect(cn('p-4')).toBe('p-4');
  });

  it('merges multiple class strings', () => {
    expect(cn('flex', 'items-center')).toBe('flex items-center');
  });

  it('resolves Tailwind conflicts by keeping the last value', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4');
  });

  it('resolves conflicting text-color classes', () => {
    expect(cn('text-red-500', 'text-blue-500')).toBe('text-blue-500');
  });

  it('handles undefined and null gracefully', () => {
    expect(cn(undefined, null, 'p-2')).toBe('p-2');
  });

  it('handles conditional class objects', () => {
    expect(cn({ 'font-bold': true, italic: false })).toBe('font-bold');
  });

  it('handles array inputs', () => {
    expect(cn(['flex', 'gap-2'])).toBe('flex gap-2');
  });

  it('returns empty string when no classes are provided', () => {
    expect(cn()).toBe('');
  });

  it('keeps a type-scale size alongside a text color', () => {
    expect(cn('text-display', 'text-text')).toBe('text-display text-text');
    expect(cn('text-heading', 'text-text-muted')).toBe('text-heading text-text-muted');
    expect(cn('text-caption', 'text-text-subtle')).toBe('text-caption text-text-subtle');
    expect(cn('text-xxs', 'text-text')).toBe('text-xxs text-text');
  });

  it('keeps every size token of the theme alongside a text color', () => {
    const css = readFileSync(
      fileURLToPath(new URL('../styles/globals.css', import.meta.url)),
      'utf8'
    );
    const sizes = [...css.matchAll(/--text-([a-z-]+)--line-height:/g)].map((match) => match[1]);
    expect(sizes).toContain('verse');
    const dropped = sizes.filter(
      (size) => cn(`text-${size}`, 'text-text') !== `text-${size} text-text`
    );
    expect(dropped).toEqual([]);
  });

  it('still collapses conflicting sizes and conflicting colors', () => {
    expect(cn('text-display', 'text-title')).toBe('text-title');
    expect(cn('text-text', 'text-text-muted')).toBe('text-text-muted');
  });
});
