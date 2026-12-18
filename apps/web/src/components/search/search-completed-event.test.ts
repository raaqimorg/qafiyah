import { describe, expect, it } from 'vitest';

import { searchCompletedEvent } from './search-completed-event';

import type { SearchCompletion } from './search-completed-event';

const SEARCH: SearchCompletion = {
  query: 'ليلى',
  exact: false,
  eras: ['abbasi'],
  meters: [],
  rhymes: [],
  themes: ['ghazal', 'ritha'],
  poemTypes: [],
  collections: [],
  poets: ['tQHW'],
  poemResultCount: 12,
  poetResultCount: 1,
};

describe('searchCompletedEvent', () => {
  it('sends nothing while the search is still loading', () => {
    expect(searchCompletedEvent(null, false, SEARCH)).toBeNull();
  });

  it('counts the results and each filter kind', () => {
    expect(searchCompletedEvent(null, true, SEARCH)?.properties).toEqual({
      search_term: 'ليلى',
      poem_result_count: 12,
      poet_result_count: 1,
      has_results: true,
      is_exact: false,
      era_filter_count: 1,
      meter_filter_count: 0,
      rhyme_filter_count: 0,
      theme_filter_count: 2,
      poem_type_filter_count: 0,
      collection_filter_count: 0,
      poet_filter_count: 1,
    });
  });

  it('sends the trimmed search text as the search term', () => {
    const padded = { ...SEARCH, query: '  ليلى  ' };
    expect(searchCompletedEvent(null, true, padded)?.properties).toMatchObject({
      search_term: 'ليلى',
    });
  });

  it('sends one event for a search, however often its results change', () => {
    const first = searchCompletedEvent(null, true, SEARCH);
    const morePages = { ...SEARCH, poemResultCount: 40 };
    expect(searchCompletedEvent(first?.key ?? null, true, morePages)).toBeNull();
  });

  it('sends a new event when the search changes', () => {
    const first = searchCompletedEvent(null, true, SEARCH);
    const exact = { ...SEARCH, exact: true };
    expect(searchCompletedEvent(first?.key ?? null, true, exact)).not.toBeNull();
  });

  it('sends a new event when the poet changes', () => {
    const first = searchCompletedEvent(null, true, SEARCH);
    const otherPoet = { ...SEARCH, poets: ['yoFB'] };
    expect(searchCompletedEvent(first?.key ?? null, true, otherPoet)).not.toBeNull();
  });
});
