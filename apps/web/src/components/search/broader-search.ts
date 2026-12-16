import { match } from 'ts-pattern';

import { getSectionResultText } from './search-format';

import type { Messages } from '@/lib/i18n/messages/types';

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

export function broaderSearchSuggestion(
  broadening: Broadening,
  total: number,
  messages: Messages
): { readonly text: string; readonly actionLabel: string } {
  return {
    text: `${getSectionResultText({ count: total, messages })} ${messages.searchResults.without[broadening]}`,
    actionLabel: messages.searchResults.broaden[broadening],
  };
}
