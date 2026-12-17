import { describe, expect, test } from 'bun:test';

import { baseWord, dictionaryStems, mergeWords } from './word-bases';

const stems = dictionaryStems(await Bun.file('crates/search/hunspell/ar/ar.dic').text());

const MERGED: readonly (readonly [string, string])[] = [
  ['وسلام', 'سلام'],
  ['بسلام', 'سلام'],
  ['لنظام', 'نظام'],
  ['السيارة', 'سيارة'],
  ['والسيارة', 'سيارة'],
  ['وبالسيارة', 'سيارة'],
  ['بالقلب', 'قلب'],
  ['كالبدر', 'بدر'],
  ['للقلب', 'قلب'],
  ['اليوم', 'يوم'],
  ['الباب', 'باب'],
  ['والتقى', 'التقى'],
  ['الزمان', 'زمان'],
  ['والزمان', 'زمان'],
  ['السنين', 'سنين'],
  ['الحسين', 'حسين'],
];

const KEPT: readonly string[] = [
  'كراما',
  'فقدي',
  'وريدي',
  'فخارا',
  'والها',
  'وجد',
  'بلد',
  'فقد',
  'وله',
  'كتاب',
  'كلام',
  'الله',
  'والله',
  'بالله',
  'لله',
  'الذي',
  'التي',
  'الذين',
  'اللواتي',
  'الألى',
  'اللهم',
  'التقى',
  'التقينا',
  'التفت',
  'التوى',
  'التهب',
  'التماس',
  'والدي',
  'والده',
  'باغ',
  'لكن',
  'ولكن',
  'بها',
  'لها',
  'كما',
];

const PROCLITICS = [
  'وبال',
  'وكال',
  'فبال',
  'وال',
  'فال',
  'بال',
  'كال',
  'لل',
  'ال',
  'و',
  'ف',
  'ب',
  'ك',
  'ل',
];

function withRests(words: readonly string[]): ReadonlySet<string> {
  const found = new Set<string>();
  const pending = [...words];
  for (let word = pending.pop(); word !== undefined; word = pending.pop()) {
    if (found.has(word)) continue;
    found.add(word);
    for (const proclitic of PROCLITICS) {
      if (word.startsWith(proclitic) && word.length > proclitic.length)
        pending.push(word.slice(proclitic.length));
    }
  }
  return found;
}

const useCounts: ReadonlyMap<string, number> = new Map(
  [...withRests([...MERGED.flat(), ...KEPT])].map((word) => [word, 5])
);

describe('baseWord', () => {
  test.each(MERGED)('%s joins %s', (word, base) =>
    expect(baseWord(word, useCounts, stems)).toBe(base)
  );
  test.each(KEPT)('%s stays', (word) => expect(baseWord(word, useCounts, stems)).toBe(word));
  test('a rest of two letters stays attached', () =>
    expect(baseWord('ويد', useCounts, stems)).toBe('ويد'));
  test('a rest with one use stays attached', () =>
    expect(baseWord('وسلام', new Map([...useCounts, ['سلام', 1]]), stems)).toBe('وسلام'));
});

describe('mergeWords', () => {
  test('sums the prefixed forms into their base and drops rare words', () => {
    const counts = [
      { word: 'وسلام', useCount: 2, finalUseCount: 1 },
      { word: 'سلام', useCount: 2, finalUseCount: 2 },
      { word: 'نادر', useCount: 2, finalUseCount: 0 },
    ];
    expect(mergeWords(counts, stems, 3)).toEqual([{ word: 'سلام', useCount: 4, finalUseCount: 3 }]);
  });
});

describe('dictionaryStems', () => {
  test('reads the text before the flags on each line', () => {
    const read = dictionaryStems('3\nكتاب/Na\nسلام\n');
    expect(read.has('كتاب')).toBe(true);
    expect(read.has('سلام')).toBe(true);
  });
});
