import { describe, expect, test } from 'bun:test';

import { foldArabic, listed, median, rankOf, summarize } from './relevance-score';

describe('foldArabic', () => {
  test('drops the marks and folds the hamza carriers, alef maqsura, and ta marbuta', () => {
    expect(foldArabic('أَرَاكَ عَصِيَّ الدَّمْعِ')).toBe('اراك عصي الدمع');
    expect(foldArabic('على  الحياة')).toBe('علي الحياه');
  });
});

describe('rankOf', () => {
  const poems = [
    { slug: 's1', snippet: '', title: 'قصيدة أخرى', poet: { slug: 'aaaa' } },
    { slug: 's2', snippet: '', title: 'واحرَّ قلباه', poet: { slug: 'tzXD' } },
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
    const listing = { poems: [], poets: [], poemsTotal: 0, poetsTotal: 0, snippets: [] };
    const results = [
      { id: 'a', group: 'g', q: 'q', rank: 1, isFound: true, total: 5, ms: 1, ...listing },
      { id: 'b', group: 'g', q: 'q', rank: 4, isFound: true, total: 5, ms: 1, ...listing },
      { id: 'c', group: 'g', q: 'q', rank: null, isFound: false, total: 0, ms: 1, ...listing },
    ];
    expect(summarize(cases, results)).toEqual([
      { group: 'g', cases: 3, first: 1, top3: 1, top10: 2, reciprocalRank: 0.625, found: 2 },
    ]);
  });
});

describe('listed', () => {
  test('keeps the poem slugs, the snippets, and the poet slugs in their order', () => {
    const poems = [
      { slug: 'p1', snippet: 'a', title: 't', poet: { slug: 'x' } },
      { slug: 'p2', snippet: 'b', title: 't', poet: { slug: 'y' } },
    ];
    expect(listed(poems, [{ slug: 'z' }, { slug: 'w' }])).toEqual({
      poems: ['p1', 'p2'],
      snippets: ['a', 'b'],
      poets: ['z', 'w'],
    });
  });
});

describe('median', () => {
  test('takes the middle value, or the mean of the two middle values', () => {
    expect(median([5, 1, 9])).toBe(5);
    expect(median([4, 2])).toBe(3);
  });
});
