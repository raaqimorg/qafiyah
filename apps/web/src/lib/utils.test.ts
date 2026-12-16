import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { cn, keepCountTogether } from './utils';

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

  it('lets a later design-system token replace an earlier one in the same group', () => {
    expect(cn('h-control-md', 'h-control-lg')).toBe('h-control-lg');
    expect(cn('h-control-md', 'h-10')).toBe('h-10');
    expect(cn('size-control-md', 'size-5')).toBe('size-5');
    expect(cn('min-h-control-md', 'min-h-11')).toBe('min-h-11');
    expect(cn('min-w-control-md', 'min-w-0')).toBe('min-w-0');
    expect(cn('h-home-idle', 'h-home-results')).toBe('h-home-results');
    expect(cn('gap-verse-gap', 'gap-2')).toBe('gap-2');
    expect(cn('duration-fast', 'duration-base')).toBe('duration-base');
    expect(cn('shadow-raised', 'shadow-none')).toBe('shadow-none');
    expect(cn('rounded-md', 'rounded-sheet')).toBe('rounded-sheet');
    expect(cn('leading-6', 'leading-prose')).toBe('leading-prose');
  });

  it('keeps the prose line height alongside a type-scale size', () => {
    expect(cn('text-caption', 'leading-prose')).toBe('text-caption leading-prose');
  });

  it('merges text colors through the default color group, with no list of its own', () => {
    expect(cn('text-text', 'text-border-strong')).toBe('text-border-strong');
    const source = readFileSync(fileURLToPath(new URL('./utils.ts', import.meta.url)), 'utf8');
    expect(source).not.toContain('TEXT_COLORS');
  });
});

describe('cn with the custom utilities of the stylesheet', () => {
  it.each([
    ['min-w-0', 'min-w-verse'],
    ['grid-rows-3', 'grid-rows-page'],
    ['list-disc', 'list-arabic-indic'],
    ['animate-spin', 'animate-feeling-draw'],
    ['animate-spin', 'animate-feeling-fade'],
    ['animate-spin', 'animate-copy-check'],
    ['pb-4', 'pb-safe'],
    ['truncate', 'truncate-ink'],
  ])('lets %s and %s replace each other in either order', (plain, custom) => {
    expect(cn(plain, custom)).toBe(custom);
    expect(cn(custom, plain)).toBe(plain);
  });

  it('lets one custom animation replace another', () => {
    expect(cn('animate-feeling-draw', 'animate-feeling-fade')).toBe('animate-feeling-fade');
  });

  it('lets a later gap replace an earlier one for every spacing token of the theme', () => {
    const css = readFileSync(
      fileURLToPath(new URL('../styles/globals.css', import.meta.url)),
      'utf8'
    );
    const tokens = [...css.matchAll(/--spacing-([a-z0-9-]+):/g)].map((match) => match[1] ?? '');
    expect(tokens.length).toBeGreaterThan(0);
    for (const token of tokens) expect(cn(`gap-x-${token}`, 'gap-x-4')).toBe('gap-x-4');
  });

  it('keeps a trailing count in parentheses on one line', () => {
    expect(keepCountTogether('Poems on al-Basit (24,180 poems)')).toBe(
      'Poems on al-Basit (24,180\u00A0poems)'
    );
    expect(keepCountTogether('All meters')).toBe('All meters');
  });
});
