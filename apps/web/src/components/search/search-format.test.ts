import { describe, expect, it } from 'vitest';

import { MESSAGES } from '@/lib/i18n/messages';
import { SEARCH_RESULT_WINDOW } from '@qafiyah/config';

import { getNoResultsText, getSectionResultText } from './search-format';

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
