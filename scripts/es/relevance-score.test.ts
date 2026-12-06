import { describe, expect, test } from 'bun:test';

import { foldArabic, rankOf, summarize } from './relevance-score';

describe('foldArabic', () => {
  test('drops the marks and folds the hamza carriers, alef maqsura, and ta marbuta', () => {
    expect(foldArabic('أَرَاكَ عَصِيَّ الدَّمْعِ')).toBe('اراك عصي الدمع');
    expect(foldArabic('على  الحياة')).toBe('علي الحياه');
  });
});

describe('rankOf', () => {
  const poems = [
    { title: 'قصيدة أخرى', poet: { slug: 'aaaa' } },
    { title: 'واحرَّ قلباه', poet: { slug: 'tzXD' } },
  ];

  test('a poem case ranks the first poem of the expected poet', () => {
    expect(rankOf({ id: 'x', group: 'g', q: 'q', poem: { poet: 'tzXD' } }, poems, [])).toBe(2);
  });

  test('a poem case with a title also needs that title, read without marks', () => {
    const named = { id: 'x', group: 'g', q: 'q', poem: { poet: 'tzXD', title: 'واحر قلباه' } };
    expect(rankOf(named, poems, [])).toBe(2);
    const other = { id: 'x', group: 'g', q: 'q', poem: { poet: 'tzXD', title: 'غيرها' } };
    expect(rankOf(other, poems, [])).toBeNull();
  });

  test('a poet case ranks the poet in the poets section', () => {
    const poets = [{ slug: 'b' }, { slug: 'c' }];
    expect(rankOf({ id: 'x', group: 'g', q: 'q', poet: 'c' }, [], poets)).toBe(2);
  });
});

describe('summarize', () => {
  test('counts the ranks of each group and leaves found-only cases out of the ranks', () => {
    const cases = [
      { id: 'a', group: 'g', q: 'q', poet: 'p' },
      { id: 'b', group: 'g', q: 'q', poet: 'p' },
      { id: 'c', group: 'g', q: 'q', found: true },
    ];
    const results = [
      { id: 'a', group: 'g', q: 'q', rank: 1, isFound: true, total: 5, ms: 1 },
      { id: 'b', group: 'g', q: 'q', rank: 4, isFound: true, total: 5, ms: 1 },
      { id: 'c', group: 'g', q: 'q', rank: null, isFound: false, total: 0, ms: 1 },
    ];
    expect(summarize(cases, results)).toEqual([
      { group: 'g', cases: 3, first: 1, top3: 1, top10: 2, reciprocalRank: 0.625, found: 2 },
    ]);
  });
});
