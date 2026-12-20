import { describe, expect, it } from 'vitest';

import {
  canonicalPoetFilters,
  areAllPoetFiltersListed,
  hasPoetFilters,
  NO_POET_FILTERS,
  areSamePoetFilters,
} from './poet-filters';

const FACETS = {
  meters: [{ slug: 'altawil' }, { slug: 'alkamil' }],
  rhymes: [{ slug: 'meem' }],
  themes: [{ slug: 'alnasib' }],
};

describe('canonicalPoetFilters', () => {
  it('drops empty values, so meter= on a poet page means no meter filter', () => {
    expect(canonicalPoetFilters({ meter: [''], rhyme: ['', 'noon'], theme: [] })).toEqual({
      meter: [],
      rhyme: ['noon'],
      theme: [],
    });
  });

  it('sorts each list and drops repeats', () => {
    expect(
      canonicalPoetFilters({ meter: ['altawil', 'alkamil', 'altawil'], rhyme: ['noon'], theme: [] })
    ).toEqual({ meter: ['alkamil', 'altawil'], rhyme: ['noon'], theme: [] });
  });

  it('trims each value, so a padded value redirects once to the bare slug', () => {
    expect(
      canonicalPoetFilters({ meter: [' altawil', 'altawil '], rhyme: [' '], theme: [] })
    ).toEqual({ meter: ['altawil'], rhyme: [], theme: [] });
  });
});

describe('hasPoetFilters', () => {
  it('is true once any list has a value', () => {
    expect(hasPoetFilters(NO_POET_FILTERS)).toBe(false);
    expect(hasPoetFilters({ ...NO_POET_FILTERS, rhyme: ['meem'] })).toBe(true);
  });
});

describe('areAllPoetFiltersListed', () => {
  it('accepts a selection whose every value the facets list', () => {
    const selection = { meter: ['altawil', 'alkamil'], rhyme: [], theme: ['alnasib'] };
    expect(areAllPoetFiltersListed(selection, FACETS)).toBe(true);
  });

  it('rejects a selection with a value the facets do not list', () => {
    const selection = { meter: ['altawil'], rhyme: ['lam'], theme: [] };
    expect(areAllPoetFiltersListed(selection, FACETS)).toBe(false);
  });
});

describe('areSamePoetFilters', () => {
  it('ignores the order of values within a list', () => {
    const a = { meter: ['altawil', 'alkamil'], rhyme: [], theme: [] };
    const b = { meter: ['alkamil', 'altawil'], rhyme: [], theme: [] };
    expect(areSamePoetFilters(a, b)).toBe(true);
  });

  it('tells a changed list apart', () => {
    const a = { meter: ['altawil'], rhyme: [], theme: [] };
    expect(areSamePoetFilters(a, { ...a, meter: [] })).toBe(false);
    expect(areSamePoetFilters(a, { ...a, theme: ['alnasib'] })).toBe(false);
  });
});
