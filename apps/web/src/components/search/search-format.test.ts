import { describe, expect, it } from 'vitest';

import { MESSAGES } from '@/lib/i18n/messages';
import { MAX_SEARCH_RESULT_COUNT } from '@qafiyah/config';

import {
  getNoResultsText,
  noResultsString,
  getSearchAnnouncement,
  getSearchPageTitle,
  getSectionResultText,
} from './search-format';

const messages = MESSAGES.ar;

describe('getNoResultsText', () => {
  it('shows the filter message when no query was committed', () => {
    expect(getNoResultsText({ hasCommittedQuery: false, query: '', messages })).toEqual({
      before: 'لا توجد نتائج بهذه الفلاتر',
      query: '',
      after: '',
      isArabic: false,
    });
  });

  it('quotes the query and strips non-Arabic characters', () => {
    const parts = getNoResultsText({ hasCommittedQuery: true, query: 'حبabc', messages });
    expect(parts.query).toBe('حب');
    expect(parts.isArabic).toBe(true);
    expect(parts.before).toBe('لا توجد نتائج لـ "');
    expect(parts.after).toBe('"');
  });

  it('echoes the raw query and marks it not Arabic when nothing Arabic is left', () => {
    const parts = getNoResultsText({
      hasCommittedQuery: true,
      query: 'zzqqxx',
      messages: MESSAGES.en,
    });
    expect(parts).toEqual({
      before: 'No results for "',
      query: 'zzqqxx',
      after: '"',
      isArabic: false,
    });
    expect(noResultsString(parts)).toBe('No results for "zzqqxx"');
  });

  it('keeps an Arabic query as its own part inside the English sentence', () => {
    const parts = getNoResultsText({ hasCommittedQuery: true, query: 'حب', messages: MESSAGES.en });
    expect(parts).toEqual({ before: 'No results for "', query: 'حب', after: '"', isArabic: true });
  });

  it('truncates a long query to the display length', () => {
    const parts = getNoResultsText({ hasCommittedQuery: true, query: 'ا'.repeat(50), messages });
    expect(parts.query).toBe(`${'ا'.repeat(20)}...`);
  });
});

describe('getSectionResultText', () => {
  it('reports the result count', () => {
    expect(getSectionResultText({ count: 5, messages })).toContain('٥');
    expect(getSectionResultText({ count: MAX_SEARCH_RESULT_COUNT - 1, messages })).toBe(
      'عثر على ٩٬٩٩٩ نتيجة'
    );
  });

  it('says more than the result window when the count reaches it', () => {
    expect(getSectionResultText({ count: MAX_SEARCH_RESULT_COUNT, messages })).toBe(
      'عثر على أكثر من ١٠٬٠٠٠ نتيجة'
    );
  });
});

describe('getSearchAnnouncement', () => {
  const counts = { poetCount: 2, poemCount: 5, noResultsText: 'لا نتائج', messages };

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
