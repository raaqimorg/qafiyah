import { describe, expect, it } from 'vitest';

import { searchQueryKey, searchRequestParams } from './search-request';

const base = {
  query: 'حب',
  eras: [],
  meters: [],
  rhymes: [],
  themes: [],
  poemTypes: [],
  collections: [],
  poets: [],
  exact: false,
  locale: 'ar',
} as const;

describe('searchRequestParams', () => {
  it('sends only the requested section and its cursor', () => {
    expect(
      searchRequestParams({ ...base, section: 'poems', cursor: 'c', eras: ['jahili'] })
    ).toStrictEqual({
      query: 'حب',
      sections: ['poems'],
      poemsCursor: 'c',
      era: ['jahili'],
      meter: [],
      rhyme: [],
      theme: [],
      poemType: [],
      collection: [],
      poet: [],
      exact: false,
    });
  });

  it('sends the poem type filter for poems', () => {
    expect(
      searchRequestParams({ ...base, section: 'poems', poemTypes: ['hurr'] }).poemType
    ).toStrictEqual(['hurr']);
  });

  it('sends the poet filter for poems', () => {
    expect(searchRequestParams({ ...base, section: 'poems', poets: ['tQHW'] }).poet).toStrictEqual([
      'tQHW',
    ]);
  });

  it('pages the poets section on its own param', () => {
    const params = searchRequestParams({ ...base, section: 'poets', cursor: 'c' });
    expect(params.poetsCursor).toBe('c');
    expect(params).not.toHaveProperty('poemsCursor');
    expect(params.sections).toStrictEqual(['poets']);
  });

  it('sends no cursor for the first page', () => {
    const params = searchRequestParams({ ...base, section: 'poems' });
    expect(params).not.toHaveProperty('poemsCursor');
    expect(params).not.toHaveProperty('poetsCursor');
  });

  it('blanks the poem-only facets for a poets request, which the API rejects', () => {
    const params = searchRequestParams({
      ...base,
      section: 'poets',
      meters: ['altawil'],
      rhymes: ['meem'],
      themes: ['alnasib'],
      poemTypes: ['hurr'],
      collections: ['almuallaqat'],
      poets: ['tQHW'],
      eras: ['jahili'],
    });
    expect(params.poet).toStrictEqual([]);
    expect(params.meter).toStrictEqual([]);
    expect(params.rhyme).toStrictEqual([]);
    expect(params.theme).toStrictEqual([]);
    expect(params.poemType).toStrictEqual([]);
    expect(params.collection).toStrictEqual([]);
    expect(params.era).toStrictEqual(['jahili']);
  });

  it('sends no locale for Arabic, so the root search stays Arabic only', () => {
    expect(searchRequestParams({ ...base, section: 'poems' })).not.toHaveProperty('locale');
  });

  it('sends the locale of a translated page, so search also covers its locale', () => {
    expect(searchRequestParams({ ...base, section: 'poems', locale: 'en' }).locale).toBe('en');
  });

  it('passes exact through as the boolean the API declares', () => {
    expect(searchRequestParams({ ...base, section: 'poems', exact: true }).exact).toBe(true);
  });
});

describe('searchQueryKey', () => {
  it('keys poems and poets separately', () => {
    expect(searchQueryKey({ ...base, section: 'poems' })).not.toStrictEqual(
      searchQueryKey({ ...base, section: 'poets' })
    );
  });

  it('keys each locale separately', () => {
    expect(searchQueryKey({ ...base, section: 'poems' })).not.toStrictEqual(
      searchQueryKey({ ...base, section: 'poems', locale: 'en' })
    );
  });

  it('does not vary with the cursor, which useInfiniteQuery manages', () => {
    expect(searchQueryKey({ ...base, section: 'poems' })).toStrictEqual(
      searchQueryKey({ ...base, section: 'poems', cursor: 'c' })
    );
  });
});
