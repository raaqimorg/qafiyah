import { NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX } from '@/lib/arabic';
import { withBrand } from '@/lib/seo/meta-text';
import { SEARCH_RESULT_WINDOW } from '@qafiyah/config';

import type { Messages } from '@/lib/i18n/messages/types';

const QUERY_DISPLAY_TRUNCATE_LENGTH = 20;

export function getNoResultsText({
  hasCommittedQuery,
  query,
  messages,
}: {
  readonly hasCommittedQuery: boolean;
  readonly query: string;
  readonly messages: Messages;
}): string {
  if (!hasCommittedQuery) return messages.search.noFilterResultsText;
  const arabic = query.replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '').trim();
  const cleaned = (arabic === '' ? query.trim() : arabic).slice(0, QUERY_DISPLAY_TRUNCATE_LENGTH);
  return messages.searchResults.noResultsFor(
    `${cleaned}${query.length > QUERY_DISPLAY_TRUNCATE_LENGTH ? '...' : ''}`
  );
}

export function getSectionResultText({
  count,
  messages,
}: {
  readonly count: number;
  readonly messages: Messages;
}): string {
  return messages.searchResults.found(
    messages.count('results', count),
    count >= SEARCH_RESULT_WINDOW
  );
}

export function getSearchAnnouncement({
  kind,
  poets,
  poems,
  noResultsText,
  messages,
  isRetrying = false,
}: {
  readonly kind: 'idle' | 'loading' | 'error' | 'empty' | 'results';
  readonly isRetrying?: boolean;
  readonly poets: number;
  readonly poems: number;
  readonly noResultsText: string;
  readonly messages: Messages;
}): string {
  const { search } = messages;
  const announcements = {
    idle: '',
    error: '',
    loading: isRetrying ? search.stillTrying : search.searching,
    empty: noResultsText,
    results: [
      `${search.poetsSectionTitle}: ${getSectionResultText({ count: poets, messages })}`,
      `${search.poemsSectionTitle}: ${getSectionResultText({ count: poems, messages })}`,
    ].join('. '),
  } as const satisfies Record<typeof kind, string>;
  return announcements[kind];
}

export function getSearchPageTitle(query: string, messages: Messages): string {
  return withBrand(messages.searchResults.pageTitle(query.trim()), messages.siteName);
}
