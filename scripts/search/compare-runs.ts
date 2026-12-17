import type { CaseResult } from './relevance-score';

export type Bucket = 0 | 1 | 2 | 3 | 4;

export type CaseVerdict = {
  readonly id: string;
  readonly group: string;
  readonly query: string;
  readonly rankBefore: number | null;
  readonly rankAfter: number | null;
  readonly outcome: 'win' | 'loss' | 'same';
  readonly overlap: number;
  readonly isTotalClose: boolean;
  readonly isFirstLost: boolean;
  readonly sharedPoems: number;
  readonly sameSnippets: number;
};

export type RunVerdict = {
  readonly ranking: boolean;
  readonly poets: boolean;
  readonly overlap: boolean;
  readonly totals: boolean;
  readonly snippets: boolean;
  readonly meanOverlap: number;
  readonly snippetShare: number;
  readonly passed: boolean;
};

const TOP = 10;
const MIN_MEAN_OVERLAP = 0.9;
const MIN_SNIPPET_SHARE = 0.99;
const TOTAL_SHARE = 0.02;
const TOTAL_SLACK = 5;
const POET_GROUPS = new Set(['poet-whole-name', 'poet-nickname']);

export function bucketOf(rank: number | null): Bucket {
  if (rank === null) return 4;
  if (rank === 1) return 0;
  if (rank <= 3) return 1;
  if (rank <= 10) return 2;
  if (rank <= 20) return 3;
  return 4;
}

export function overlapAt10(before: readonly string[], after: readonly string[]): number {
  const expected = before.slice(0, TOP);
  if (expected.length === 0) return 1;
  const listed = new Set(after.slice(0, TOP));
  return expected.filter((key) => listed.has(key)).length / expected.length;
}

export function isTotalClose(before: number, after: number): boolean {
  return Math.abs(before - after) <= Math.max(TOTAL_SLACK, before * TOTAL_SHARE);
}

function keys(result: CaseResult): string[] {
  return [
    ...result.poemSlugs.slice(0, TOP).map((slug) => `poem:${slug}`),
    ...result.poetSlugs.slice(0, TOP).map((slug) => `poet:${slug}`),
  ];
}

export function compareCase(before: CaseResult, after: CaseResult): CaseVerdict {
  const was = bucketOf(before.rank);
  const now = bucketOf(after.rank);
  const isFoundLost = before.isFound && !after.isFound;
  let outcome: CaseVerdict['outcome'] = 'same';
  if (isFoundLost || now > was) outcome = 'loss';
  else if (now < was) outcome = 'win';
  const snippetsAfter = new Map(
    after.poemSlugs.slice(0, TOP).map((slug, at) => [slug, after.snippets[at]] as const)
  );
  let sharedPoems = 0;
  let sameSnippets = 0;
  before.poemSlugs.slice(0, TOP).forEach((slug, at) => {
    if (!snippetsAfter.has(slug)) return;
    sharedPoems += 1;
    if (snippetsAfter.get(slug) === before.snippets[at]) sameSnippets += 1;
  });
  return {
    id: before.id,
    group: before.group,
    query: before.query,
    rankBefore: before.rank,
    rankAfter: after.rank,
    outcome,
    overlap: overlapAt10(keys(before), keys(after)),
    isTotalClose:
      isTotalClose(before.poemTotalCount, after.poemTotalCount) &&
      isTotalClose(before.poetTotalCount, after.poetTotalCount),
    isFirstLost: before.rank === 1 && after.rank !== 1,
    sharedPoems,
    sameSnippets,
  };
}

export function verdictOf(cases: readonly CaseVerdict[]): RunVerdict {
  const meanOverlap =
    cases.length === 0 ? 1 : cases.reduce((sum, entry) => sum + entry.overlap, 0) / cases.length;
  const shared = cases.reduce((sum, entry) => sum + entry.sharedPoems, 0);
  const same = cases.reduce((sum, entry) => sum + entry.sameSnippets, 0);
  const snippetShare = shared === 0 ? 1 : same / shared;
  const ranking = cases.every((entry) => entry.outcome !== 'loss');
  const poets = cases.every((entry) => !POET_GROUPS.has(entry.group) || !entry.isFirstLost);
  const overlap = meanOverlap >= MIN_MEAN_OVERLAP;
  const totals = cases.every((entry) => entry.isTotalClose);
  const snippets = snippetShare >= MIN_SNIPPET_SHARE;
  return {
    ranking,
    poets,
    overlap,
    totals,
    snippets,
    meanOverlap,
    snippetShare,
    passed: ranking && poets && overlap && totals && snippets,
  };
}
