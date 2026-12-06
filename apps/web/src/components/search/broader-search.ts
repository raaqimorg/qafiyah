import { match } from 'ts-pattern';

import { getSectionResultText } from './search-format';

export type Broadening = 'filters' | 'exact' | 'filters-and-exact';

export function broadeningFor({
  hasCommittedQuery,
  hasFilters,
  isExact,
}: {
  readonly hasCommittedQuery: boolean;
  readonly hasFilters: boolean;
  readonly isExact: boolean;
}): Broadening | null {
  if (!hasCommittedQuery) return null;
  return match({ hasFilters, isExact })
    .with({ hasFilters: true, isExact: true }, () => 'filters-and-exact' as const)
    .with({ hasFilters: true }, () => 'filters' as const)
    .with({ isExact: true }, () => 'exact' as const)
    .otherwise(() => null);
}

const WITHOUT: Readonly<Record<Broadening, string>> = {
  filters: 'دون الفلاتر',
  exact: 'دون التطابق الحرفي',
  'filters-and-exact': 'دون الفلاتر والتطابق الحرفي',
};

const ACTION: Readonly<Record<Broadening, string>> = {
  filters: 'إزالة الفلاتر',
  exact: 'إلغاء التطابق الحرفي',
  'filters-and-exact': 'إزالة الفلاتر والتطابق الحرفي',
};

export function broaderSearchSuggestion(
  broadening: Broadening,
  total: number
): { readonly text: string; readonly actionLabel: string } {
  return {
    text: `${getSectionResultText({ count: total })} ${WITHOUT[broadening]}`,
    actionLabel: ACTION[broadening],
  };
}
