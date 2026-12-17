import { describe, expect, test } from 'bun:test';

import { bucketOf, compareCase, isTotalClose, overlapAt10, verdictOf } from './compare-runs';

import type { CaseResult } from './relevance-score';

const run = (overrides: Partial<CaseResult>): CaseResult => ({
  id: 'x',
  group: 'verse',
  query: 'q',
  rank: 1,
  isFound: true,
  totalCount: 10,
  milliseconds: 1,
  poemSlugs: ['a', 'b'],
  poetSlugs: [],
  poemTotalCount: 10,
  poetTotalCount: 0,
  snippets: ['sa', 'sb'],
  ...overrides,
});

describe('bucketOf', () => {
  test('puts a rank in 1, 2 to 3, 4 to 10, 11 to 20, or none', () => {
    expect([1, 2, 3, 4, 10, 11, 20, null].map((rank) => bucketOf(rank))).toEqual([
      0, 1, 1, 2, 2, 3, 3, 4,
    ]);
  });
});

describe('compareCase', () => {
  test('rank 3 to rank 1 is a win', () => {
    expect(compareCase(run({ rank: 3 }), run({ rank: 1 })).outcome).toBe('win');
  });

  test('rank 3 to rank 2 stays in one bucket and is the same', () => {
    expect(compareCase(run({ rank: 3 }), run({ rank: 2 })).outcome).toBe('same');
  });

  test('a found query that the candidate does not find is a loss', () => {
    const after = run({
      rank: null,
      isFound: false,
      poemSlugs: [],
      snippets: [],
      poemTotalCount: 0,
    });
    expect(compareCase(run({ rank: null }), after).outcome).toBe('loss');
  });

  test('counts the identical snippets of the poems that both runs list', () => {
    const after = run({ poemSlugs: ['b', 'c'], snippets: ['sb', 'sc'] });
    const verdict = compareCase(run({}), after);
    expect([verdict.sharedPoems, verdict.sameSnippets]).toEqual([1, 1]);
  });
});

describe('overlapAt10', () => {
  test('is the share of the first list that the second also holds', () => {
    expect(overlapAt10(['a', 'b'], ['b', 'c'])).toBe(0.5);
  });

  test('is 1 for two empty lists', () => {
    expect(overlapAt10([], [])).toBe(1);
  });
});

describe('isTotalClose', () => {
  test('allows 2 percent or 5 results, whichever is larger', () => {
    expect(isTotalClose(100, 104)).toBe(true);
    expect(isTotalClose(1000, 1030)).toBe(false);
  });
});

describe('verdictOf', () => {
  test('a mean overlap of 0.89 fails the overlap line', () => {
    const cases = Array.from({ length: 100 }, (_, at) => ({
      ...compareCase(run({}), run({})),
      overlap: at < 89 ? 1 : 0,
    }));
    const verdict = verdictOf(cases);
    expect(verdict.overlap).toBe(false);
    expect(verdict.passed).toBe(false);
  });

  test('a run compared with itself passes every line', () => {
    const verdict = verdictOf([compareCase(run({}), run({}))]);
    expect(verdict.passed).toBe(true);
  });
});
