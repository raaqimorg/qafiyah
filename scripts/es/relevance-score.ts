export type RelevanceCase = {
  readonly id: string;
  readonly group: string;
  readonly q: string;
  readonly poem?: { readonly poet: string; readonly title?: string };
  readonly poet?: string;
  readonly found?: boolean;
};

export type PoemHit = { readonly title: string; readonly poet: { readonly slug: string } };
export type PoetHit = { readonly slug: string };

export type CaseResult = {
  readonly id: string;
  readonly group: string;
  readonly q: string;
  readonly rank: number | null;
  readonly isFound: boolean;
  readonly total: number;
  readonly ms: number;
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
  poems: readonly PoemHit[],
  poets: readonly PoetHit[]
): number | null {
  const index = expected.poem
    ? poems.findIndex(
        (hit) =>
          hit.poet.slug === expected.poem?.poet &&
          (expected.poem.title === undefined ||
            foldArabic(hit.title) === foldArabic(expected.poem.title))
      )
    : poets.findIndex((hit) => hit.slug === expected.poet);
  return index < 0 ? null : index + 1;
}

export function isRanked(expected: RelevanceCase): boolean {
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
