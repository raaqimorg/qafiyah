import { describe, expect, it } from 'vitest';

import { MESSAGES } from '@/lib/i18n/messages';

import { broaderSearchSuggestion, broadeningFor } from './broader-search';

describe('broadeningFor', () => {
  it('offers nothing to a browse without a query', () => {
    expect(broadeningFor({ hasCommittedQuery: false, hasFilters: true, isExact: true })).toBeNull();
  });

  it('offers nothing to a plain search, which has nothing to drop', () => {
    expect(
      broadeningFor({ hasCommittedQuery: true, hasFilters: false, isExact: false })
    ).toBeNull();
  });

  it('names what the search can drop: the filters, the exact match, or both', () => {
    expect(broadeningFor({ hasCommittedQuery: true, hasFilters: true, isExact: false })).toBe(
      'filters'
    );
    expect(broadeningFor({ hasCommittedQuery: true, hasFilters: false, isExact: true })).toBe(
      'exact'
    );
    expect(broadeningFor({ hasCommittedQuery: true, hasFilters: true, isExact: true })).toBe(
      'filters-and-exact'
    );
  });
});

describe('broaderSearchSuggestion', () => {
  it('counts the results without what it drops, and names the action', () => {
    expect(broaderSearchSuggestion('exact', 35, MESSAGES.ar)).toEqual({
      text: 'عثر على ٣٥ نتيجة دون التطابق الحرفي',
      actionLabel: 'إلغاء التطابق الحرفي',
    });
  });

  it('says more than the cap when the count reaches it', () => {
    expect(broaderSearchSuggestion('filters', 10_000, MESSAGES.ar).text).toBe(
      'عثر على أكثر من ١٠٬٠٠٠ نتيجة دون الفلاتر'
    );
  });
});
