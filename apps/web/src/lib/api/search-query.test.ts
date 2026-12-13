import { describe, expect, it } from 'vitest';

import { searchQueryKey, searchQueryParams } from './search-query';

const base = {
  q: 'حب',
  eras: [],
  meters: [],
  rhymes: [],
  themes: [],
  poemTypes: [],
  collections: [],
  exact: false,
  locale: 'ar',
} as const;

describe('searchQueryParams', () => {
  it('sends only the requested section and its cursor', () => {
    expect(
      searchQueryParams({ ...base, type: 'poems', cursor: 'c', eras: ['jahili'] })
    ).toStrictEqual({
      q: 'حب',
      types: ['poems'],
      poemsCursor: 'c',
      era: ['jahili'],
      meter: [],
      rhyme: [],
      theme: [],
      poemType: [],
      collection: [],
      poet: [],
      exact: 'false',
    });
  });

  it('sends the verse form filter for poems', () => {
    expect(
      searchQueryParams({ ...base, type: 'poems', poemTypes: ['hurr'] }).poemType
    ).toStrictEqual(['hurr']);
  });

  it('pages the poets section on its own param', () => {
    const params = searchQueryParams({ ...base, type: 'poets', cursor: 'c' });
    expect(params.poetsCursor).toBe('c');
    expect(params).not.toHaveProperty('poemsCursor');
    expect(params.types).toStrictEqual(['poets']);
  });

  it('sends no cursor for the first page', () => {
    const params = searchQueryParams({ ...base, type: 'poems' });
    expect(params).not.toHaveProperty('poemsCursor');
    expect(params).not.toHaveProperty('poetsCursor');
  });

  it('blanks the poem-only facets for a poets request, which the API rejects', () => {
    const params = searchQueryParams({
      ...base,
      type: 'poets',
      meters: ['altawil'],
      rhymes: ['meem'],
      themes: ['alnasib'],
      poemTypes: ['hurr'],
      collections: ['almuallaqat'],
      eras: ['jahili'],
    });
    expect(params.meter).toStrictEqual([]);
    expect(params.rhyme).toStrictEqual([]);
    expect(params.theme).toStrictEqual([]);
    expect(params.poemType).toStrictEqual([]);
    expect(params.collection).toStrictEqual([]);
    expect(params.era).toStrictEqual(['jahili']);
  });

  it('sends no locale for Arabic, so the root search stays Arabic only', () => {
    expect(searchQueryParams({ ...base, type: 'poems' })).not.toHaveProperty('locale');
  });

  it('sends the locale of a translated page, so search also covers its language', () => {
    expect(searchQueryParams({ ...base, type: 'poems', locale: 'en' }).locale).toBe('en');
  });

  it('passes exact through as the literal the API declares', () => {
    expect(searchQueryParams({ ...base, type: 'poems', exact: true }).exact).toBe('true');
  });
});

describe('searchQueryKey', () => {
  it('keys poems and poets separately', () => {
    expect(searchQueryKey({ ...base, type: 'poems' })).not.toStrictEqual(
      searchQueryKey({ ...base, type: 'poets' })
    );
  });

  it('keys each language separately', () => {
    expect(searchQueryKey({ ...base, type: 'poems' })).not.toStrictEqual(
      searchQueryKey({ ...base, type: 'poems', locale: 'en' })
    );
  });

  it('does not vary with the cursor, which useInfiniteQuery manages', () => {
    expect(searchQueryKey({ ...base, type: 'poems' })).toStrictEqual(
      searchQueryKey({ ...base, type: 'poems', cursor: 'c' })
    );
  });
});
