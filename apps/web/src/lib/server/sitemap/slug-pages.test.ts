import { describe, expect, it, vi } from 'vitest';

import { POEM_SLUGS_PER_PAGE } from '@qafiyah/config';

import { collectPagedSlugs, nthSlugPage, parsePageParam, countPages } from './slug-pages';

describe('countPages', () => {
  it('is at least 1', () => expect(countPages(0, POEM_SLUGS_PER_PAGE)).toBe(1));
  it('rounds up to whole pages', () => {
    expect(countPages(POEM_SLUGS_PER_PAGE, POEM_SLUGS_PER_PAGE)).toBe(1);
    expect(countPages(POEM_SLUGS_PER_PAGE + 1, POEM_SLUGS_PER_PAGE)).toBe(2);
  });
});

describe('parsePageParam', () => {
  it('parses a positive integer string', () => {
    expect(parsePageParam('1')).toBe(1);
    expect(parsePageParam('42')).toBe(42);
  });
  it('returns null for undefined, non-numeric, zero, negative, or decimal', () => {
    expect(parsePageParam(undefined)).toBeNull();
    expect(parsePageParam('abc')).toBeNull();
    expect(parsePageParam('0')).toBeNull();
    expect(parsePageParam('-3')).toBeNull();
    expect(parsePageParam('1.5')).toBeNull();
  });
  it('returns null for a zero-padded number, so each page has one spelling', () => {
    expect(parsePageParam('01')).toBeNull();
    expect(parsePageParam('0007')).toBeNull();
  });
});

const PAGES: Record<string, { slugs: string[]; nextCursor: string | null }> = {
  first: { slugs: ['a', 'b'], nextCursor: 'c2' },
  c2: { slugs: ['c', 'd'], nextCursor: 'c3' },
  c3: { slugs: ['e'], nextCursor: null },
};

const fetchPage = (cursor: string | undefined) => Promise.resolve(PAGES[cursor ?? 'first'] ?? null);

describe('collectPagedSlugs', () => {
  it('follows next through every page, in page order', async () => {
    expect(await collectPagedSlugs(fetchPage)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('returns an empty list when the first page is missing', async () => {
    expect(await collectPagedSlugs(() => Promise.resolve(null))).toEqual([]);
  });
});

describe('nthSlugPage', () => {
  it('walks next to the page asked for', async () => {
    expect((await nthSlugPage(fetchPage, 1))?.slugs).toEqual(['a', 'b']);
    expect((await nthSlugPage(fetchPage, 3))?.slugs).toEqual(['e']);
  });

  it('is null past the last page', async () => {
    expect(await nthSlugPage(fetchPage, 4)).toBeNull();
  });

  it('starts from the nearest page it has seen', async () => {
    const cursors = new Map<number, string>();
    const counted = vi.fn(fetchPage);
    await nthSlugPage(counted, 2, cursors);
    counted.mockClear();
    expect((await nthSlugPage(counted, 3, cursors))?.slugs).toEqual(['e']);
    expect(counted).toHaveBeenCalledTimes(2);
    expect(counted).toHaveBeenNthCalledWith(1, 'c2');
  });
});
