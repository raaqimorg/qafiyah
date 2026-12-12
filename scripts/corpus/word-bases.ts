export type WordCount = {
  readonly word: string;
  readonly uses: number;
  readonly finalUses: number;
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
const MIN_REST_USES = 2;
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
  uses: ReadonlyMap<string, number>,
  stems: ReadonlySet<string>
): string {
  for (const proclitic of PROCLITICS) {
    if (!word.startsWith(proclitic)) continue;
    const rest = word.slice(proclitic.length);
    if (rest.length < MIN_REST_LETTERS || (uses.get(rest) ?? 0) < MIN_REST_USES) continue;
    if (staysWhole(word, proclitic, stems)) continue;
    return baseWord(rest, uses, stems);
  }
  return word;
}

export function mergeWords(
  counts: readonly WordCount[],
  stems: ReadonlySet<string>,
  minUses: number
): WordCount[] {
  const uses = new Map(counts.map((count) => [count.word, count.uses]));
  const merged = new Map<string, { uses: number; finalUses: number }>();
  for (const count of counts) {
    const base = baseWord(count.word, uses, stems);
    const total = merged.get(base) ?? { uses: 0, finalUses: 0 };
    merged.set(base, {
      uses: total.uses + count.uses,
      finalUses: total.finalUses + count.finalUses,
    });
  }
  return [...merged]
    .filter(([word, total]) => word.length >= MIN_WORD_LETTERS && total.uses >= minUses)
    .map(([word, total]) => ({ word, ...total }))
    .sort((a, b) => (a.word < b.word ? -1 : 1));
}
