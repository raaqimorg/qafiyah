import { describe, expect, it } from 'vitest';

import { derivePagination, hasReachedFirstPage, readCursor } from './pagination';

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

describe('derivePagination', () => {
  const buildUrl = (cursor: string) => `/x?cursor=${cursor}`;

  it('links both directions on a middle page', () => {
    expect(derivePagination({ nextCursor: 'n', previousCursor: 'p' }, buildUrl)).toStrictEqual({
      nextUrl: '/x?cursor=n',
      previousUrl: '/x?cursor=p',
    });
  });

  it('links forward only on the first page', () => {
    expect(derivePagination({ nextCursor: 'n', previousCursor: null }, buildUrl)).toStrictEqual({
      nextUrl: '/x?cursor=n',
      previousUrl: undefined,
    });
  });

  it('links back only on the last page', () => {
    expect(derivePagination({ nextCursor: null, previousCursor: 'p' }, buildUrl)).toStrictEqual({
      nextUrl: undefined,
      previousUrl: '/x?cursor=p',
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
