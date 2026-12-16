export type RelevanceCase = {
  readonly id: string;
  readonly group: string;
  readonly q: string;
  readonly poem?: { readonly poet: string; readonly title?: string };
  readonly poet?: string;
  readonly found?: boolean;
};

export type PoemSearchResult = {
  readonly slug: string;
  readonly snippet: string;
  readonly title: string;
  readonly poet: { readonly slug: string };
};
export type PoetSearchResult = { readonly slug: string };

export type CaseResult = {
  readonly id: string;
  readonly group: string;
  readonly q: string;
  readonly rank: number | null;
  readonly isFound: boolean;
  readonly total: number;
  readonly ms: number;
  readonly poems: readonly string[];
  readonly poets: readonly string[];
  readonly poemsTotal: number;
  readonly poetsTotal: number;
  readonly snippets: readonly string[];
};

export type GroupSummary = {
  readonly group: string;
  readonly cases: number;
  readonly first: number;
  readonly top3: number;
  readonly top10: number;
  readonly reciprocalRank: number;
  readonly found: number;
};

const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
const LETTER_FOLDS: readonly (readonly [RegExp, string])[] = [
  [/[أإآٱ]/g, 'ا'],
  [/ى/g, 'ي'],
  [/ة/g, 'ه'],
];

export function foldArabic(text: string): string {
  let folded = text.normalize('NFKC').replaceAll(ARABIC_MARKS, '');
  for (const [pattern, letter] of LETTER_FOLDS) folded = folded.replaceAll(pattern, letter);
  return folded.replaceAll(/\s+/g, ' ').trim();
}

export function rankOf(
  expected: RelevanceCase,
  poems: readonly PoemSearchResult[],
  poets: readonly PoetSearchResult[]
): number | null {
  const index = expected.poem
    ? poems.findIndex(
        (result) =>
          result.poet.slug === expected.poem?.poet &&
          (expected.poem.title === undefined ||
            foldArabic(result.title) === foldArabic(expected.poem.title))
      )
    : poets.findIndex((result) => result.slug === expected.poet);
  return index < 0 ? null : index + 1;
}

function isRanked(expected: RelevanceCase): boolean {
  return expected.poem !== undefined || expected.poet !== undefined;
}

export function summarize(
  cases: readonly RelevanceCase[],
  results: readonly CaseResult[]
): GroupSummary[] {
  const groups = [...new Set(cases.map((entry) => entry.group))];
  return groups.map((group) => {
    const inGroup = results.filter((result) => result.group === group);
    const ranked = inGroup.filter((result) => {
      const entry = cases.find((candidate) => candidate.id === result.id);
      return entry !== undefined && isRanked(entry);
    });
    const within = (limit: number): number =>
      ranked.filter((result) => result.rank !== null && result.rank <= limit).length;
    const reciprocal = ranked.reduce(
      (sum, result) => sum + (result.rank === null ? 0 : 1 / result.rank),
      0
    );
    return {
      group,
      cases: inGroup.length,
      first: within(1),
      top3: within(3),
      top10: within(10),
      reciprocalRank: ranked.length === 0 ? 0 : reciprocal / ranked.length,
      found: inGroup.filter((result) => result.isFound).length,
    };
  });
}

export function listed(
  poems: readonly PoemSearchResult[],
  poets: readonly PoetSearchResult[]
): { readonly poems: string[]; readonly snippets: string[]; readonly poets: string[] } {
  return {
    poems: poems.map((result) => result.slug),
    snippets: poems.map((result) => result.snippet),
    poets: poets.map((result) => result.slug),
  };
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}
