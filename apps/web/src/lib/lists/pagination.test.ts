import { describe, expect, it } from 'vitest';

import { derivePagination, hasReachedFirstPage, readCursor, pageNumberOf } from './pagination';

describe('readCursor', () => {
  it('reads the cursor param', () => {
    expect(readCursor(new URL('https://x.test/meters/altawil?cursor=eyJhZnRlciI6MzB9'))).toBe(
      'eyJhZnRlciI6MzB9'
    );
  });
  it('treats an absent or empty cursor as the first page', () => {
    expect(readCursor(new URL('https://x.test/meters/altawil'))).toBeUndefined();
    expect(readCursor(new URL('https://x.test/meters/altawil?cursor='))).toBeUndefined();
  });
});

describe('pageNumberOf', () => {
  it('reads the page number that the API sent', () => {
    expect(pageNumberOf({ nextCursor: null, previousCursor: 'p', pageNumber: 3 })).toBe(3);
  });
  it('is 1 for a cursor from before page numbers', () => {
    expect(pageNumberOf({ nextCursor: null, previousCursor: 'p', pageNumber: null })).toBe(1);
  });
});

describe('derivePagination', () => {
  const buildUrl = (cursor: string | undefined) =>
    cursor === undefined ? '/x' : `/x?cursor=${cursor}`;

  it('links both directions on a middle page, with the cursors', () => {
    expect(derivePagination({ nextCursor: 'n', previousCursor: 'p' }, 3, buildUrl)).toStrictEqual({
      nextUrl: '/x?cursor=n',
      previousUrl: '/x?cursor=p',
    });
  });

  it('links forward only on the first page', () => {
    expect(derivePagination({ nextCursor: 'n', previousCursor: null }, 1, buildUrl)).toStrictEqual({
      nextUrl: '/x?cursor=n',
      previousUrl: undefined,
    });
  });

  it('links back from page 2 to the bare first page, which needs no redirect', () => {
    expect(derivePagination({ nextCursor: null, previousCursor: 'p' }, 2, buildUrl)).toStrictEqual({
      nextUrl: undefined,
      previousUrl: '/x',
    });
  });
});

describe('hasReachedFirstPage', () => {
  it('is true when a cursor leads back to the first page', () => {
    expect(hasReachedFirstPage('p', { nextCursor: 'n', previousCursor: null })).toBe(true);
  });
  it('is false for the bare first page and for any later page', () => {
    expect(hasReachedFirstPage(undefined, { nextCursor: 'n', previousCursor: null })).toBe(false);
    expect(hasReachedFirstPage('n', { nextCursor: null, previousCursor: 'p' })).toBe(false);
  });
});
