import { useEffect, useRef } from 'react';

import { captureEvent } from '@/lib/analytics/capture-event';

import type { Properties } from 'posthog-js';

export type SearchCompletion = {
  readonly query: string;
  readonly exact: boolean;
  readonly eras: readonly string[];
  readonly meters: readonly string[];
  readonly rhymes: readonly string[];
  readonly themes: readonly string[];
  readonly poemTypes: readonly string[];
  readonly collections: readonly string[];
  readonly poemResultCount: number;
  readonly poetResultCount: number;
};

type SearchCompletedEvent = {
  readonly key: string;
  readonly properties: Properties;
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
  ]);
}

function searchCompletedProperties(completion: SearchCompletion): Properties {
  const hasResults = completion.poemResultCount + completion.poetResultCount > 0;
  const query = completion.query.trim();
  return {
    poem_results: completion.poemResultCount,
    poet_results: completion.poetResultCount,
    has_results: hasResults,
    exact: completion.exact,
    era_filters: completion.eras.length,
    meter_filters: completion.meters.length,
    rhyme_filters: completion.rhymes.length,
    theme_filters: completion.themes.length,
    poem_type_filters: completion.poemTypes.length,
    collection_filters: completion.collections.length,
    ...(hasResults || query === '' ? {} : { query }),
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
    captureEvent('search_completed', event.properties);
  }, [isSettled, completion]);
}
