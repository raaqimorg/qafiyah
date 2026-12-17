import { match } from 'ts-pattern';

import type { PoemSearchResult, PoetSearchResult } from '@/lib/api/schema-types';

export type SectionStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'success';
      readonly results: readonly (PoemSearchResult | PoetSearchResult)[];
    }
  | {
      readonly kind: 'success-fetching-more';
      readonly results: readonly (PoemSearchResult | PoetSearchResult)[];
    }
  | { readonly kind: 'error' };

type SearchStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'results' };

export function deriveSectionStatus(input: {
  readonly canSearch: boolean;
  readonly isError: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isSuccess: boolean;
  readonly results: readonly (PoemSearchResult | PoetSearchResult)[];
}): SectionStatus {
  return match(input)
    .with({ canSearch: false }, () => ({ kind: 'idle' as const }))
    .with({ isError: true }, () => ({ kind: 'error' as const }))
    .with({ isFetchingNextPage: true }, () => ({
      kind: 'success-fetching-more' as const,
      results: input.results,
    }))
    .with({ isSuccess: true }, () => ({ kind: 'success' as const, results: input.results }))
    .otherwise(() => ({ kind: 'loading' as const }));
}

type ActiveSection = {
  readonly status: SectionStatus;
  readonly total: number;
};

export function deriveSearchStatus(sections: readonly ActiveSection[]): SearchStatus {
  const active = sections.filter((section) => section.status.kind !== 'idle');
  if (active.length === 0) return { kind: 'idle' };
  if (active.some((section) => section.status.kind === 'loading')) return { kind: 'loading' };
  if (active.every((section) => section.status.kind === 'error')) return { kind: 'error' };

  const survivingTotal = active
    .filter((section) => section.status.kind !== 'error')
    .reduce((sum, section) => sum + section.total, 0);

  return survivingTotal === 0 ? { kind: 'empty' } : { kind: 'results' };
}
