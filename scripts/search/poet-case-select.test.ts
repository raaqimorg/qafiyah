import { describe, expect, test } from 'bun:test';

import { poetCases } from './poet-case-select';

const poet = (slug: string, name: string, nickname: string | null, poemCount = 3) => ({
  slug,
  name,
  nickname,
  poemCount,
  sortKey: slug,
});

describe('poetCases', () => {
  test('takes minor poets with a whole name of two words that no other poet shares once folded', () => {
    const poets = [
      poet('a', 'أحمد علي', null),
      poet('b', 'احمد علي', null),
      poet('c', 'زهير', null),
      poet('d', 'سالم بن سعيد', null, 40),
      poet('e', 'سالم بن مبارك', null),
    ];
    expect(poetCases(poets, 5, 0).names.map((entry) => entry.expectedPoetSlug)).toEqual(['e']);
  });

  test('takes nicknames that differ from the name and that no poet has as a name or a nickname', () => {
    const poets = [
      poet('a', 'خالد سعد', 'الشريف'),
      poet('b', 'محمد سعد', 'الشريف'),
      poet('c', 'علي سعد', 'الأمير'),
      poet('d', 'ابو الطيب', 'ابو الطيب'),
      poet('e', 'الامير', null),
      poet('f', 'سعد ماجد', 'الحكيم'),
    ];
    expect(poetCases(poets, 0, 5).nicknames).toEqual([
      { id: 'nick-f', group: 'poet-nickname', query: 'الحكيم', expectedPoetSlug: 'f' },
    ]);
  });

  test('orders by the given order key and stops at the counts', () => {
    const poets = [poet('b', 'سعد ماجد', null), poet('a', 'خالد سعد', null)];
    expect(poetCases(poets, 1, 0).names).toEqual([
      { id: 'name-a', group: 'poet-whole-name', query: 'خالد سعد', expectedPoetSlug: 'a' },
    ]);
  });
});
