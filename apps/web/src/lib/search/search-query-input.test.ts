import { describe, expect, it } from 'vitest';

import { MESSAGES } from '@/lib/i18n/messages';

import { queryInputError, submitSearchText, validateQueryLength } from './search-query-input';

describe('validateQueryLength', () => {
  it('passes text at or under the query length limit', () => {
    expect(validateQueryLength('حب', MESSAGES.ar)).toBeNull();
    expect(validateQueryLength('ا'.repeat(100), MESSAGES.ar)).toBeNull();
  });

  it('returns the localized error past the limit', () => {
    expect(validateQueryLength('ا'.repeat(101), MESSAGES.ar)).toContain('100');
  });
});

describe('submitSearchText', () => {
  const ARABIC_ONLY = 'البحث بالعربية فقط';

  it('keeps the shown message when an empty field is submitted', () => {
    expect(submitSearchText('', ARABIC_ONLY, MESSAGES.ar)).toEqual({
      error: ARABIC_ONLY,
      submits: true,
    });
  });

  it('clears the shown message when real text is submitted', () => {
    expect(submitSearchText('حب', ARABIC_ONLY, MESSAGES.ar)).toEqual({
      error: null,
      submits: true,
    });
  });

  it('blocks a query past the length limit and shows why', () => {
    const outcome = submitSearchText('ا'.repeat(101), null, MESSAGES.ar);
    expect(outcome.submits).toBe(false);
    expect(outcome.error).toContain('100');
  });
});

describe('queryInputError', () => {
  it('flags Latin text on an Arabic page, also when the query came from a link', () => {
    expect(queryInputError('love', MESSAGES.ar)).toBe(MESSAGES.ar.search.unsupportedQueryError);
  });

  it('accepts Latin text on an English page', () => {
    expect(queryInputError('love', MESSAGES.en)).toBeNull();
  });

  it('accepts Arabic text with diacritics on an Arabic page', () => {
    expect(queryInputError('قَلب', MESSAGES.ar)).toBeNull();
  });
});
