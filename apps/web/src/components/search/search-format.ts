import { NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX } from '@/lib/arabic';
import { withBrand } from '@/lib/seo/meta-text';
import { MAX_SEARCH_RESULT_COUNT } from '@qafiyah/config';

import type { Messages } from '@/lib/i18n/messages/types';

const QUERY_DISPLAY_TRUNCATE_LENGTH = 20;

export type NoResultsParts = {
  readonly before: string;
  readonly query: string;
  readonly after: string;
  readonly isArabic: boolean;
};

export function getNoResultsText({
  hasCommittedQuery,
  query,
  messages,
}: {
  readonly hasCommittedQuery: boolean;
  readonly query: string;
  readonly messages: Messages;
}): NoResultsParts {
  if (!hasCommittedQuery) {
    return { before: messages.search.noFilterResultsText, query: '', after: '', isArabic: false };
  }
  const arabic = query.replace(NOT_BASIC_ARABIC_DIGIT_OR_SPACE_REGEX, '').trim();
  const cleaned = (arabic === '' ? query.trim() : arabic).slice(0, QUERY_DISPLAY_TRUNCATE_LENGTH);
  const shown = `${cleaned}${query.length > QUERY_DISPLAY_TRUNCATE_LENGTH ? '...' : ''}`;
  const sentence = messages.searchResults.noResultsFor(shown);
  const start = sentence.indexOf(shown);
  return {
    before: sentence.slice(0, start),
    query: shown,
    after: sentence.slice(start + shown.length),
    isArabic: arabic !== '',
  };
}

export function noResultsString({ before, query, after }: NoResultsParts): string {
  return `${before}${query}${after}`;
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
    count >= MAX_SEARCH_RESULT_COUNT
  );
}

export function getSearchAnnouncement({
  kind,
  poetCount,
  poemCount,
  noResultsText,
  messages,
  isRetrying = false,
}: {
  readonly kind: 'idle' | 'loading' | 'error' | 'empty' | 'results';
  readonly isRetrying?: boolean;
  readonly poetCount: number;
  readonly poemCount: number;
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
      `${search.poetsSectionTitle}: ${getSectionResultText({ count: poetCount, messages })}`,
      `${search.poemsSectionTitle}: ${getSectionResultText({ count: poemCount, messages })}`,
    ].join('. '),
  } as const satisfies Record<typeof kind, string>;
  return announcements[kind];
}

export function getSearchPageTitle(query: string, messages: Messages): string {
  return withBrand(messages.searchResults.pageTitle(query.trim()), messages.siteName);
}
