import { NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX } from '@/lib/arabic';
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
  const cleaned = query
    .replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '')
    .slice(0, QUERY_DISPLAY_TRUNCATE_LENGTH);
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
