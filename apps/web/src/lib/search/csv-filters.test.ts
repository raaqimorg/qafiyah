import { describe, expect, it, vi } from 'vitest';

import { MESSAGES } from '@/lib/i18n/messages';

import {
  createCsvFilterSetter,
  queryInputError,
  splitCsvIds,
  submitSearchText,
  validateText,
} from './csv-filters';

describe('validateText', () => {
  it('passes text at or under the query length limit', () => {
    expect(validateText('حب', MESSAGES.ar)).toBeNull();
    expect(validateText('ا'.repeat(100), MESSAGES.ar)).toBeNull();
  });

  it('returns the localized error past the limit', () => {
    expect(validateText('ا'.repeat(101), MESSAGES.ar)).toContain('100');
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

describe('splitCsvIds', () => {
  it('splits a comma string and trims each id', () => {
    expect(splitCsvIds('jahili, abbasi ,')).toEqual(['jahili', 'abbasi']);
  });

  it('passes an array through, dropping blank entries', () => {
    expect(splitCsvIds(['a', '', 'b'])).toEqual(['a', 'b']);
    expect(splitCsvIds(['a', ' '])).toEqual(['a']);
  });

  it('returns an empty list for an empty string', () => {
    expect(splitCsvIds('')).toEqual([]);
  });
});

describe('createCsvFilterSetter', () => {
  it('joins an array and calls the setter with the joined value', () => {
    const setter = vi.fn();
    createCsvFilterSetter(setter)(['a', ' b']);
    expect(setter).toHaveBeenCalledWith('a,b');
  });

  it('calls the setter with null for an empty selection', () => {
    const setter = vi.fn();
    createCsvFilterSetter(setter)('');
    expect(setter).toHaveBeenCalledWith(null);
  });
});

describe('queryInputError', () => {
  it('flags Latin text on an Arabic page, also when the query came from a link', () => {
    expect(queryInputError('love', MESSAGES.ar)).toBe(MESSAGES.ar.search.arabicOnlyError);
  });

  it('accepts Latin text on an English page', () => {
    expect(queryInputError('love', MESSAGES.en)).toBeNull();
  });

  it('accepts Arabic text with diacritics on an Arabic page', () => {
    expect(queryInputError('قَلب', MESSAGES.ar)).toBeNull();
  });
});
