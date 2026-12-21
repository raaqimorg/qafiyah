import { describe, expect, it } from 'vitest';

import {
  derivePagination,
  hasMalformedListParams,
  readCursor,
  pageCursorOf,
  pageNumberOf,
  redirectsToFirstPage,
} from './pagination';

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
  const fullPage = { data: Array.from({ length: 30 }), totalCount: 95 };

  it('links both directions from a middle page and counts the pages', () => {
    expect(
      derivePagination({ ...fullPage, nextCursor: 'n', previousCursor: 'p' }, 3, buildUrl)
    ).toStrictEqual({
      nextUrl: '/x?cursor=n',
      previousUrl: '/x?cursor=p',
      pageNumber: 3,
      pageCount: 4,
    });
  });

  it('links forward only on the first page', () => {
    expect(
      derivePagination({ ...fullPage, nextCursor: 'n', previousCursor: null }, 1, buildUrl)
    ).toStrictEqual({
      nextUrl: '/x?cursor=n',
      previousUrl: undefined,
      pageNumber: 1,
      pageCount: 4,
    });
  });

  it('links back from page 2 to the bare first page, which needs no redirect', () => {
    const view = derivePagination(
      { data: Array.from({ length: 5 }), totalCount: 35, nextCursor: null, previousCursor: 'p' },
      2,
      buildUrl
    );
    expect(view.previousUrl).toBe('/x');
  });

  it('counts the last page by its own number, since it may hold fewer items', () => {
    const view = derivePagination(
      { data: Array.from({ length: 5 }), totalCount: 95, nextCursor: null, previousCursor: 'p' },
      4,
      buildUrl
    );
    expect(view.pageCount).toBe(4);
  });

  it('counts at least one more page while a next cursor exists', () => {
    const view = derivePagination(
      { data: Array.from({ length: 30 }), totalCount: 10, nextCursor: 'n', previousCursor: 'p' },
      5,
      buildUrl
    );
    expect(view.pageCount).toBe(6);
  });
});

describe('redirectsToFirstPage', () => {
  it('is true when a cursor leads back to the first page', () => {
    expect(
      redirectsToFirstPage('p', { nextCursor: 'n', previousCursor: null, pageNumber: 1 })
    ).toBe(true);
  });
  it('is true when the API cannot number the page of a cursor', () => {
    expect(
      redirectsToFirstPage('p', { nextCursor: 'n', previousCursor: 'q', pageNumber: null })
    ).toBe(true);
  });
  it('is false for the bare first page and for any numbered later page', () => {
    expect(
      redirectsToFirstPage(undefined, { nextCursor: 'n', previousCursor: null, pageNumber: 1 })
    ).toBe(false);
    expect(
      redirectsToFirstPage('n', { nextCursor: null, previousCursor: 'p', pageNumber: 2 })
    ).toBe(false);
  });
});

describe('hasMalformedListParams', () => {
  const at = (search: string) => new URL(`https://x.test/poets${search}`);
  it('accepts a cursor of base64url text and slug-shaped filters', () => {
    expect(hasMalformedListParams(at('?cursor=eyJhZnRlciI6MzB9_-'))).toBe(false);
    expect(hasMalformedListParams(at('?era=jahili&era=&cursor='), ['era'])).toBe(false);
  });
  it('refuses any other cursor', () => {
    expect(hasMalformedListParams(at(`?cursor=${'!'.repeat(10)}`))).toBe(true);
    expect(hasMalformedListParams(at(`?cursor=${'a'.repeat(513)}`))).toBe(true);
  });
  it('refuses a filter value that is not a term slug, and too many values', () => {
    expect(hasMalformedListParams(at('?era=%D8%A8'), ['era'])).toBe(true);
    expect(hasMalformedListParams(at(`?era=${'a'.repeat(65)}`), ['era'])).toBe(true);
    expect(hasMalformedListParams(at(`?meter=a${'&meter=a'.repeat(100)}`), ['meter'])).toBe(true);
    expect(hasMalformedListParams(at('?era=%D8%A8'))).toBe(false);
  });
});

describe('pageCursorOf', () => {
  it('prefers the cursor the API names for the page', () => {
    expect(pageCursorOf('back', { cursor: 'forward' })).toBe('forward');
  });

  it('keeps the request cursor when the API names none', () => {
    expect(pageCursorOf('c', { cursor: null })).toBe('c');
    expect(pageCursorOf(undefined, { cursor: null })).toBeUndefined();
  });
});
