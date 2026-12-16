import { describe, expect, it, vi } from 'vitest';

import { createCsvFilterSetter, splitCsvSlugs } from './csv-filters';

describe('splitCsvSlugs', () => {
  it('splits a comma string and trims each slug', () => {
    expect(splitCsvSlugs('jahili, abbasi ,')).toEqual(['jahili', 'abbasi']);
  });

  it('passes an array through, dropping blank entries', () => {
    expect(splitCsvSlugs(['a', '', 'b'])).toEqual(['a', 'b']);
    expect(splitCsvSlugs(['a', ' '])).toEqual(['a']);
  });

  it('returns an empty list for an empty string', () => {
    expect(splitCsvSlugs('')).toEqual([]);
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
