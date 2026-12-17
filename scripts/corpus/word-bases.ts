export type WordCount = {
  readonly word: string;
  readonly useCount: number;
  readonly finalUseCount: number;
};

const SUFFIXES = [
  '',
  'ا',
  'ي',
  'ه',
  'ك',
  'ها',
  'هم',
  'هن',
  'كم',
  'نا',
  'ني',
  'ان',
  'ين',
  'ون',
  'ات',
  'تي',
  'ته',
  'تها',
  'ية',
  'ة',
];
const FEMININE_SUFFIXES: ReadonlySet<string> = new Set(['ة', 'تي', 'ته', 'تها']);
const SINGLE_PROCLITICS: ReadonlySet<string> = new Set(['و', 'ف', 'ب', 'ك', 'ل']);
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
const ARTICLE_WORDS: ReadonlySet<string> = new Set([
  'الله',
  'اللهم',
  'الذي',
  'التي',
  'الذين',
  'اللذان',
  'اللذين',
  'اللتان',
  'اللتين',
  'اللواتي',
  'اللاتي',
  'اللائي',
  'الألى',
]);
const MIN_REST_LETTERS = 3;
const MIN_REST_USE_COUNT = 2;
const MIN_WORD_LETTERS = 2;

export function dictionaryStems(dic: string): ReadonlySet<string> {
  return new Set(
    dic
      .split('\n')
      .map((line) => (line.split('/')[0] ?? '').trim())
      .filter((stem) => stem !== '')
  );
}

function hasOwnStem(word: string, stems: ReadonlySet<string>): boolean {
  return SUFFIXES.some((suffix) => {
    if (!word.endsWith(suffix) || word.length - suffix.length < 2) return false;
    const rest = word.slice(0, word.length - suffix.length);
    return stems.has(rest) || (FEMININE_SUFFIXES.has(suffix) && stems.has(`${rest}ة`));
  });
}

function staysWhole(word: string, proclitic: string, stems: ReadonlySet<string>): boolean {
  if (SINGLE_PROCLITICS.has(proclitic)) return hasOwnStem(word, stems);
  if (proclitic === 'لل') return false;
  const fromArticle = word.slice(proclitic.length - 2);
  return (
    ARTICLE_WORDS.has(fromArticle) || (fromArticle.startsWith('الت') && stems.has(fromArticle))
  );
}

export function baseWord(
  word: string,
  useCounts: ReadonlyMap<string, number>,
  stems: ReadonlySet<string>
): string {
  for (const proclitic of PROCLITICS) {
    if (!word.startsWith(proclitic)) continue;
    const rest = word.slice(proclitic.length);
    if (rest.length < MIN_REST_LETTERS || (useCounts.get(rest) ?? 0) < MIN_REST_USE_COUNT) continue;
    if (staysWhole(word, proclitic, stems)) continue;
    return baseWord(rest, useCounts, stems);
  }
  return word;
}

export function mergeWords(
  counts: readonly WordCount[],
  stems: ReadonlySet<string>,
  minUseCount: number
): WordCount[] {
  const useCounts = new Map(counts.map((count) => [count.word, count.useCount]));
  const merged = new Map<string, { useCount: number; finalUseCount: number }>();
  for (const count of counts) {
    const base = baseWord(count.word, useCounts, stems);
    const total = merged.get(base) ?? { useCount: 0, finalUseCount: 0 };
    merged.set(base, {
      useCount: total.useCount + count.useCount,
      finalUseCount: total.finalUseCount + count.finalUseCount,
    });
  }
  return [...merged]
    .filter(([word, total]) => word.length >= MIN_WORD_LETTERS && total.useCount >= minUseCount)
    .map(([word, total]) => ({ word, ...total }))
    .sort((a, b) => (a.word < b.word ? -1 : 1));
}
