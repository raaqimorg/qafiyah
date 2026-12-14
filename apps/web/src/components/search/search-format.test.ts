import { describe, expect, it } from 'vitest';

import { MESSAGES } from '@/lib/i18n/messages';
import { SEARCH_RESULT_WINDOW } from '@qafiyah/config';

import {
  getNoResultsText,
  getSearchAnnouncement,
  getSearchPageTitle,
  getSectionResultText,
} from './search-format';

const messages = MESSAGES.ar;

describe('getNoResultsText', () => {
  it('shows the filter message when no query was committed', () => {
    expect(getNoResultsText({ hasCommittedQuery: false, query: '', messages })).toBe(
      'لم يُعثر على نتائج بهذه الفلاتر'
    );
  });

  it('quotes the query and strips non-Arabic characters', () => {
    expect(getNoResultsText({ hasCommittedQuery: true, query: 'حب123', messages })).toContain('حب');
  });

  it('echoes the raw query when nothing Arabic is left after cleaning', () => {
    expect(
      getNoResultsText({ hasCommittedQuery: true, query: 'zzqqxx', messages: MESSAGES.en })
    ).toBe('No results for "zzqqxx"');
  });

  it('truncates a long query to the display length', () => {
    const text = getNoResultsText({ hasCommittedQuery: true, query: 'ا'.repeat(50), messages });
    expect(text).toContain('...');
    expect(text).toContain('"');
  });
});

describe('getSectionResultText', () => {
  it('reports the result count', () => {
    expect(getSectionResultText({ count: 5, messages })).toContain('٥');
    expect(getSectionResultText({ count: SEARCH_RESULT_WINDOW - 1, messages })).toBe(
      'عثر على ٩٬٩٩٩ نتيجة'
    );
  });

  it('says more than the result window when the count reaches it', () => {
    expect(getSectionResultText({ count: SEARCH_RESULT_WINDOW, messages })).toBe(
      'عثر على أكثر من ١٠٬٠٠٠ نتيجة'
    );
  });
});

describe('getSearchAnnouncement', () => {
  const counts = { poets: 2, poems: 5, noResultsText: 'لا نتائج', messages };

  it('announces that the search is running while it loads', () => {
    expect(getSearchAnnouncement({ ...counts, kind: 'loading' })).toBe(messages.search.searching);
  });

  it('says it is still trying after a failed attempt', () => {
    expect(getSearchAnnouncement({ ...counts, kind: 'loading', isRetrying: true })).toBe(
      messages.search.stillTrying
    );
  });

  it('announces the poet and poem counts once results arrive', () => {
    const text = getSearchAnnouncement({ ...counts, kind: 'results' });
    expect(text).toContain(messages.search.poetsSectionTitle);
    expect(text).toContain('٥');
  });

  it('announces the empty result text', () => {
    expect(getSearchAnnouncement({ ...counts, kind: 'empty' })).toBe('لا نتائج');
  });

  it('stays silent while idle and on error, where the error card alerts', () => {
    expect(getSearchAnnouncement({ ...counts, kind: 'idle' })).toBe('');
    expect(getSearchAnnouncement({ ...counts, kind: 'error' })).toBe('');
  });
});

describe('getSearchPageTitle', () => {
  it('names the committed query and the site', () => {
    expect(getSearchPageTitle(' love ', MESSAGES.en)).toBe(
      `Search for "love" | ${MESSAGES.en.siteName}`
    );
    expect(getSearchPageTitle('قلب', MESSAGES.ar)).toBe(`البحث عن "قلب" | ${MESSAGES.ar.siteName}`);
  });
});
