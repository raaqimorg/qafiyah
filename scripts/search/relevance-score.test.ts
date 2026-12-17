import { describe, expect, test } from 'bun:test';

import { foldArabicLetters, listed, median, rankOf, summarize } from './relevance-score';

describe('foldArabicLetters', () => {
  test('drops the marks and folds the hamza carriers, alef maqsura, and ta marbuta', () => {
    expect(foldArabicLetters('أَرَاكَ عَصِيَّ الدَّمْعِ')).toBe('اراك عصي الدمع');
    expect(foldArabicLetters('على  الحياة')).toBe('علي الحياه');
  });
});

describe('rankOf', () => {
  const poems = [
    { slug: 's1', snippet: '', title: 'قصيدة أخرى', poet: { slug: 'aaaa' } },
    { slug: 's2', snippet: '', title: 'واحرَّ قلباه', poet: { slug: 'tzXD' } },
  ];

  test('a poem case ranks the first poem of the expected poet', () => {
    expect(
      rankOf({ id: 'x', group: 'g', query: 'q', expectedPoem: { poetSlug: 'tzXD' } }, poems, [])
    ).toBe(2);
  });

  test('a poem case with a title also needs that title, read without marks', () => {
    const named = {
      id: 'x',
      group: 'g',
      query: 'q',
      expectedPoem: { poetSlug: 'tzXD', title: 'واحر قلباه' },
    };
    expect(rankOf(named, poems, [])).toBe(2);
    const other = {
      id: 'x',
      group: 'g',
      query: 'q',
      expectedPoem: { poetSlug: 'tzXD', title: 'غيرها' },
    };
    expect(rankOf(other, poems, [])).toBeNull();
  });

  test('a poet case ranks the poet in the poets section', () => {
    const poets = [{ slug: 'b' }, { slug: 'c' }];
    expect(rankOf({ id: 'x', group: 'g', query: 'q', expectedPoetSlug: 'c' }, [], poets)).toBe(2);
  });
});

describe('summarize', () => {
  test('counts the ranks of each group and leaves found-only cases out of the ranks', () => {
    const cases = [
      { id: 'a', group: 'g', query: 'q', expectedPoetSlug: 'p' },
      { id: 'b', group: 'g', query: 'q', expectedPoetSlug: 'p' },
      { id: 'c', group: 'g', query: 'q', isFoundOnly: true },
    ];
    const listing = {
      poemSlugs: [],
      poetSlugs: [],
      poemTotalCount: 0,
      poetTotalCount: 0,
      snippets: [],
    };
    const result = { group: 'g', query: 'q', isFound: true, totalCount: 5, milliseconds: 1 };
    const results = [
      { ...result, id: 'a', rank: 1, ...listing },
      { ...result, id: 'b', rank: 4, ...listing },
      { ...result, id: 'c', rank: null, isFound: false, totalCount: 0, ...listing },
    ];
    expect(summarize(cases, results)).toEqual([
      {
        group: 'g',
        caseCount: 3,
        firstCount: 1,
        top3Count: 1,
        top10Count: 2,
        reciprocalRank: 0.625,
        foundCount: 2,
      },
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
      poemSlugs: ['p1', 'p2'],
      snippets: ['a', 'b'],
      poetSlugs: ['z', 'w'],
    });
  });
});

describe('median', () => {
  test('takes the middle value, or the mean of the two middle values', () => {
    expect(median([5, 1, 9])).toBe(5);
    expect(median([4, 2])).toBe(3);
  });
});
