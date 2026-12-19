import { describe, expect, it } from 'vitest';

import { derivePagination, hasReachedFirstPage, readCursor, readPageNumber } from './pagination';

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

describe('readPageNumber', () => {
  const read = (search: string) => {
    const url = new URL(`https://x.test/meters/altawil${search}`);
    return readPageNumber(url, readCursor(url));
  };

  it('reads the page number that rides with a cursor', () => {
    expect(read('?cursor=c&page=3')).toBe(3);
  });
  it('is 1 without a cursor, whatever the page param says', () => {
    expect(read('?page=3')).toBe(1);
  });
  it('is 1 for a missing or malformed page number', () => {
    for (const search of [
      '?cursor=c',
      '?cursor=c&page=',
      '?cursor=c&page=0',
      '?cursor=c&page=02',
      '?cursor=c&page=x',
      '?cursor=c&page=-2',
    ]) {
      expect(read(search)).toBe(1);
    }
  });
});

describe('derivePagination', () => {
  const buildUrl = (cursor: string | undefined, pageNumber: number) =>
    cursor === undefined ? '/x' : `/x?cursor=${cursor}&page=${pageNumber}`;

  it('links both directions on a middle page, one page number apart', () => {
    expect(derivePagination({ nextCursor: 'n', previousCursor: 'p' }, 3, buildUrl)).toStrictEqual({
      nextUrl: '/x?cursor=n&page=4',
      previousUrl: '/x?cursor=p&page=2',
    });
  });

  it('links forward only on the first page', () => {
    expect(derivePagination({ nextCursor: 'n', previousCursor: null }, 1, buildUrl)).toStrictEqual({
      nextUrl: '/x?cursor=n&page=2',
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
