import { Schema } from 'effect';

export const RelevanceCase = Schema.Struct({
  id: Schema.String,
  group: Schema.String,
  query: Schema.String,
  expectedPoem: Schema.optionalKey(
    Schema.Struct({ poetSlug: Schema.String, title: Schema.optionalKey(Schema.String) })
  ),
  expectedPoetSlug: Schema.optionalKey(Schema.String),
  isFoundOnly: Schema.optionalKey(Schema.Boolean),
});
export type RelevanceCase = typeof RelevanceCase.Type;

export const PoemSearchResult = Schema.Struct({
  slug: Schema.String,
  snippet: Schema.String,
  title: Schema.String,
  poet: Schema.Struct({ slug: Schema.String }),
});
export type PoemSearchResult = typeof PoemSearchResult.Type;

export const PoetSearchResult = Schema.Struct({ slug: Schema.String });
export type PoetSearchResult = typeof PoetSearchResult.Type;

export const CaseResult = Schema.Struct({
  id: Schema.String,
  group: Schema.String,
  query: Schema.String,
  rank: Schema.NullOr(Schema.Number),
  isFound: Schema.Boolean,
  totalCount: Schema.Number,
  milliseconds: Schema.Number,
  poemSlugs: Schema.Array(Schema.String),
  poetSlugs: Schema.Array(Schema.String),
  poemTotalCount: Schema.Number,
  poetTotalCount: Schema.Number,
  snippets: Schema.Array(Schema.String),
});
export type CaseResult = typeof CaseResult.Type;

export type GroupSummary = {
  readonly group: string;
  readonly caseCount: number;
  readonly firstCount: number;
  readonly top3Count: number;
  readonly top10Count: number;
  readonly reciprocalRank: number;
  readonly foundCount: number;
};

const DIACRITICS_AND_TATWEEL = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
const LETTER_FOLDS: readonly (readonly [RegExp, string])[] = [
  [/[أإآٱ]/g, 'ا'],
  [/ى/g, 'ي'],
  [/ة/g, 'ه'],
];

export function foldArabicLetters(text: string): string {
  let folded = text.normalize('NFKC').replaceAll(DIACRITICS_AND_TATWEEL, '');
  for (const [pattern, letter] of LETTER_FOLDS) folded = folded.replaceAll(pattern, letter);
  return folded.replaceAll(/\s+/g, ' ').trim();
}

export function rankOf(
  expected: RelevanceCase,
  poems: readonly PoemSearchResult[],
  poets: readonly PoetSearchResult[]
): number | null {
  const index = expected.expectedPoem
    ? poems.findIndex(
        (result) =>
          result.poet.slug === expected.expectedPoem?.poetSlug &&
          (expected.expectedPoem.title === undefined ||
            foldArabicLetters(result.title) === foldArabicLetters(expected.expectedPoem.title))
      )
    : poets.findIndex((result) => result.slug === expected.expectedPoetSlug);
  return index < 0 ? null : index + 1;
}

function isRanked(expected: RelevanceCase): boolean {
  return expected.expectedPoem !== undefined || expected.expectedPoetSlug !== undefined;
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
      caseCount: inGroup.length,
      firstCount: within(1),
      top3Count: within(3),
      top10Count: within(10),
      reciprocalRank: ranked.length === 0 ? 0 : reciprocal / ranked.length,
      foundCount: inGroup.filter((result) => result.isFound).length,
    };
  });
}

export function listed(
  poems: readonly PoemSearchResult[],
  poets: readonly PoetSearchResult[]
): { readonly poemSlugs: string[]; readonly snippets: string[]; readonly poetSlugs: string[] } {
  return {
    poemSlugs: poems.map((result) => result.slug),
    snippets: poems.map((result) => result.snippet),
    poetSlugs: poets.map((result) => result.slug),
  };
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}
