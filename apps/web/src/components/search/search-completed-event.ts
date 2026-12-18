import { useEffect, useRef } from 'react';

import { trackEvent, type EventParams } from '@/lib/analytics/track-event';

export type SearchCompletion = {
  readonly query: string;
  readonly exact: boolean;
  readonly eras: readonly string[];
  readonly meters: readonly string[];
  readonly rhymes: readonly string[];
  readonly themes: readonly string[];
  readonly poemTypes: readonly string[];
  readonly collections: readonly string[];
  readonly poets: readonly string[];
  readonly poemResultCount: number;
  readonly poetResultCount: number;
};

type SearchCompletedEvent = {
  readonly key: string;
  readonly properties: EventParams;
};

function searchKey(completion: SearchCompletion): string {
  return JSON.stringify([
    completion.query.trim(),
    completion.exact,
    completion.eras,
    completion.meters,
    completion.rhymes,
    completion.themes,
    completion.poemTypes,
    completion.collections,
    completion.poets,
  ]);
}

function searchCompletedProperties(completion: SearchCompletion): EventParams {
  const hasResults = completion.poemResultCount + completion.poetResultCount > 0;
  return {
    search_term: completion.query.trim(),
    poem_result_count: completion.poemResultCount,
    poet_result_count: completion.poetResultCount,
    has_results: hasResults,
    is_exact: completion.exact,
    era_filter_count: completion.eras.length,
    meter_filter_count: completion.meters.length,
    rhyme_filter_count: completion.rhymes.length,
    theme_filter_count: completion.themes.length,
    poem_type_filter_count: completion.poemTypes.length,
    collection_filter_count: completion.collections.length,
    poet_filter_count: completion.poets.length,
  };
}

export function searchCompletedEvent(
  lastKey: string | null,
  isSettled: boolean,
  completion: SearchCompletion
): SearchCompletedEvent | null {
  if (!isSettled) return null;
  const key = searchKey(completion);
  if (key === lastKey) return null;
  return { key, properties: searchCompletedProperties(completion) };
}

export function useSearchCompletedEvent(isSettled: boolean, completion: SearchCompletion): void {
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const event = searchCompletedEvent(lastKeyRef.current, isSettled, completion);
    if (event === null) return;
    lastKeyRef.current = event.key;
    trackEvent('search', event.properties);
  }, [isSettled, completion]);
}
