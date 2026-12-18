'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { parseAsBoolean, useQueryState } from 'nuqs';
import { useEffect, useRef, useState } from 'react';
import * as v from 'valibot';

import { poetSlugSchema } from '@/lib/api/brands';
import { apiBrowser } from '@/lib/api/browser-client';
import { localeParam } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { createCsvFilterSetter, splitCsvSlugs } from '@/lib/search/csv-filters';
import {
  queryInputError,
  sanitizeQueryInput,
  submitSearchText,
} from '@/lib/search/search-query-input';
import { searchQueryKey, searchRequestParams } from '@/lib/search/search-request';

import { broadeningFor } from './broader-search';
import { usePoetName } from './poet-filter';
import { useSearchCompletedEvent } from './search-completed-event';
import { getSearchPageTitle } from './search-format';
import { deriveSearchStatus, deriveSectionStatus } from './search-status';

import type { PoemSearchResult, PoetSearchResult, SearchResponse } from '@/lib/api/schema-types';
import type { SearchInput, SearchRequestParams } from '@/lib/search/search-request';
import type { Locale } from '@qafiyah/config';
import type React from 'react';

const INFINITE_SCROLL_THRESHOLD = 0.1;
const SEARCH_RESULTS_STALE_TIME_MILLISECONDS = 5 * 60 * 1000;

async function requestSearch(
  params:
    | SearchRequestParams
    | { readonly query: string; readonly exact: false; readonly locale?: Locale }
): Promise<SearchResponse> {
  const { data, error, response } = await apiBrowser.GET('/search', {
    params: { query: params },
  });
  if (data === undefined) {
    throw error instanceof Error
      ? error
      : new Error(`search request failed with HTTP ${response.status}`);
  }
  return data;
}

function fetchSearch(input: SearchInput): Promise<SearchResponse> {
  return requestSearch(searchRequestParams(input));
}

async function fetchBroaderTotal(query: string, locale: Locale): Promise<number> {
  const data = await requestSearch({ query, exact: false, ...localeParam(locale) });
  return (data.poems?.totalCount ?? 0) + (data.poets?.totalCount ?? 0);
}

function useInfiniteScroll(
  fetchNextPage: () => unknown,
  hasNextPage: boolean | undefined,
  isFetchingNextPage: boolean
) {
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting === true && hasNextPage === true && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { root: null, rootMargin: '200px', threshold: INFINITE_SCROLL_THRESHOLD }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [sentinel, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return { loadMoreRef: setSentinel };
}

type PoemsSearchSection = {
  readonly results: readonly PoemSearchResult[];
  readonly total: number;
  readonly isFetchingNextPage: boolean;
  readonly onLoadMore: () => void;
  readonly hasNextPage: boolean;
};

type PoetsSearchSection = {
  readonly results: readonly PoetSearchResult[];
  readonly total: number;
  readonly isFetchingNextPage: boolean;
  readonly loadMoreRef: React.Ref<HTMLDivElement>;
};

export function useSearch() {
  const messages = useMessages();
  const [query, setQuery] = useQueryState('q', { defaultValue: '' });
  const [eraSlugs, setEraSlugs] = useQueryState('era_slugs', { defaultValue: '' });
  const [meterSlugs, setMeterSlugs] = useQueryState('meter_slugs', { defaultValue: '' });
  const [rhymeSlugs, setRhymeSlugs] = useQueryState('rhyme_slugs', { defaultValue: '' });
  const [themeSlugs, setThemeSlugs] = useQueryState('theme_slugs', { defaultValue: '' });
  const [poemTypeSlugs, setPoemTypeSlugs] = useQueryState('poem_type_slugs', { defaultValue: '' });
  const [collectionSlugs, setCollectionSlugs] = useQueryState('collection_slugs', {
    defaultValue: '',
  });
  const [poetSlug, setPoetSlug] = useQueryState('poet_slug', { defaultValue: '' });
  const [exact, setExact] = useQueryState('exact', parseAsBoolean.withDefault(false));
  const [inputValue, setInputValue] = useState(query);
  const [syncedQuery, setSyncedQuery] = useState(query);
  const [validationError, setValidationError] = useState<string | null>(() =>
    query === '' ? null : queryInputError(query, messages)
  );
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  if (query !== syncedQuery) {
    setSyncedQuery(query);
    setInputValue(query);
    setValidationError(query === '' ? null : queryInputError(query, messages));
  }

  const selectedEras = splitCsvSlugs(eraSlugs);
  const selectedRhymes = splitCsvSlugs(rhymeSlugs);
  const selectedMeters = splitCsvSlugs(meterSlugs);
  const selectedThemes = splitCsvSlugs(themeSlugs);
  const selectedPoemTypes = splitCsvSlugs(poemTypeSlugs);
  const selectedCollections = splitCsvSlugs(collectionSlugs);
  const selectedPoets = v.is(poetSlugSchema, poetSlug) ? [poetSlug] : [];
  const poetName = usePoetName(selectedPoets[0], messages.locale).data ?? null;

  const hasFilters =
    selectedEras.length > 0 ||
    selectedRhymes.length > 0 ||
    selectedMeters.length > 0 ||
    selectedThemes.length > 0 ||
    selectedPoemTypes.length > 0 ||
    selectedCollections.length > 0 ||
    selectedPoets.length > 0;
  const hasPoetFilters = selectedEras.length > 0;
  const hasCommittedQuery = query.trim().length > 0;

  const homeTitle = useRef<string | null>(null);
  useEffect(() => {
    homeTitle.current ??= document.title;
    document.title = hasCommittedQuery ? getSearchPageTitle(query, messages) : homeTitle.current;
  }, [hasCommittedQuery, query, messages]);
  const hasInputText = inputValue.trim().length > 0;
  const committedQueryIsValid = query === '' || queryInputError(query, messages) === null;
  const canSearchPoems = committedQueryIsValid && (hasCommittedQuery || hasFilters);
  const canSearchPoets =
    committedQueryIsValid && selectedPoets.length === 0 && (hasCommittedQuery || hasPoetFilters);

  const searchInput = (
    section: SearchInput['section'],
    cursor: string | undefined
  ): SearchInput => ({
    query,
    section,
    cursor,
    eras: selectedEras,
    meters: selectedMeters,
    rhymes: selectedRhymes,
    themes: selectedThemes,
    poemTypes: selectedPoemTypes,
    collections: selectedCollections,
    poets: selectedPoets,
    exact,
    locale: messages.locale,
  });

  const poemsInfiniteQuery = useInfiniteQuery({
    queryKey: searchQueryKey(searchInput('poems', undefined)),
    queryFn: ({ pageParam }) => fetchSearch(searchInput('poems', pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: SearchResponse) => lastPage.poems?.nextCursor ?? undefined,
    enabled: canSearchPoems,
    staleTime: SEARCH_RESULTS_STALE_TIME_MILLISECONDS,
    refetchOnWindowFocus: false,
  });

  const poetsInfiniteQuery = useInfiniteQuery({
    queryKey: searchQueryKey(searchInput('poets', undefined)),
    queryFn: ({ pageParam }) => fetchSearch(searchInput('poets', pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: SearchResponse) => lastPage.poets?.nextCursor ?? undefined,
    enabled: canSearchPoets,
    staleTime: SEARCH_RESULTS_STALE_TIME_MILLISECONDS,
    refetchOnWindowFocus: false,
  });

  const poemResults: readonly PoemSearchResult[] =
    poemsInfiniteQuery.data?.pages.flatMap((p) => p.poems?.data ?? []) ?? [];
  const poemsTotal = poemsInfiniteQuery.data?.pages[0]?.poems?.totalCount ?? 0;

  const poetResults: readonly PoetSearchResult[] =
    poetsInfiniteQuery.data?.pages.flatMap((p) => p.poets?.data ?? []) ?? [];
  const poetsTotal = poetsInfiniteQuery.data?.pages[0]?.poets?.totalCount ?? 0;

  const poemsStatus = deriveSectionStatus({
    canSearch: canSearchPoems,
    isError: poemsInfiniteQuery.isError,
    isFetchingNextPage: poemsInfiniteQuery.isFetchingNextPage,
    isSuccess: poemsInfiniteQuery.isSuccess,
    results: poemResults,
  });
  const poetsStatus = deriveSectionStatus({
    canSearch: canSearchPoets,
    isError: poetsInfiniteQuery.isError,
    isFetchingNextPage: poetsInfiniteQuery.isFetchingNextPage,
    isSuccess: poetsInfiniteQuery.isSuccess,
    results: poetResults,
  });

  const searchStatus = deriveSearchStatus([
    { status: poemsStatus, total: poemsTotal },
    { status: poetsStatus, total: poetsTotal },
  ]);

  const broadening =
    searchStatus.kind === 'empty'
      ? broadeningFor({ hasCommittedQuery, hasFilters, isExact: exact })
      : null;
  const broaderQuery = useQuery({
    queryKey: ['search', 'broader', query, messages.locale],
    queryFn: () => fetchBroaderTotal(query, messages.locale),
    enabled: broadening !== null,
    staleTime: SEARCH_RESULTS_STALE_TIME_MILLISECONDS,
    refetchOnWindowFocus: false,
  });
  const broaderTotal = broaderQuery.data ?? 0;

  const isSettled = searchStatus.kind === 'results' || searchStatus.kind === 'empty';
  const hasPartialFailure = poemsStatus.kind === 'error' || poetsStatus.kind === 'error';
  useSearchCompletedEvent(isSettled && !hasPartialFailure, {
    query,
    exact,
    eras: selectedEras,
    meters: selectedMeters,
    rhymes: selectedRhymes,
    themes: selectedThemes,
    poemTypes: selectedPoemTypes,
    collections: selectedCollections,
    poets: selectedPoets,
    poemResultCount: poemsTotal,
    poetResultCount: poetsTotal,
  });

  const { loadMoreRef: poetsLoadMoreRef } = useInfiniteScroll(
    poetsInfiniteQuery.fetchNextPage,
    poetsInfiniteQuery.hasNextPage,
    poetsInfiniteQuery.isFetchingNextPage
  );

  const handleErasChange = createCsvFilterSetter(setEraSlugs);
  const handleMetersChange = createCsvFilterSetter(setMeterSlugs);
  const handleRhymesChange = createCsvFilterSetter(setRhymeSlugs);
  const handleThemesChange = createCsvFilterSetter(setThemeSlugs);
  const handlePoemTypesChange = createCsvFilterSetter(setPoemTypeSlugs);
  const handleCollectionsChange = createCsvFilterSetter(setCollectionSlugs);
  const handlePoetChange = (slug: string | null) => {
    void setPoetSlug(slug);
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    setInputValue(sanitizeQueryInput(raw, messages));
    setValidationError(queryInputError(raw, messages));
  };

  const handleSearch = () => {
    const trimmed = inputValue.trim();
    const { error, submits } = submitSearchText(trimmed, validationError, messages);
    setValidationError(error);
    if (!submits) return;
    if (isFilterPanelOpen) setIsFilterPanelOpen(false);
    if (trimmed !== query.trim()) void setQuery(trimmed, { history: 'push' });
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleSearch();
    }
  };

  const handleInputBlur = () => {
    const trimmed = inputValue.trim();
    if (trimmed.length === 0 || trimmed === query.trim()) return;
    handleSearch();
  };

  const handleToggleFilters = () => {
    setIsFilterPanelOpen(!isFilterPanelOpen);
  };

  const handleToggleExact = () => {
    void setExact((prev) => !prev);
  };

  const handleBroadenSearch = () => {
    void setEraSlugs(null);
    void setMeterSlugs(null);
    void setRhymeSlugs(null);
    void setThemeSlugs(null);
    void setPoemTypeSlugs(null);
    void setCollectionSlugs(null);
    void setPoetSlug(null);
    void setExact(false);
  };

  const handleRetry = () => {
    void poemsInfiniteQuery.refetch();
    void poetsInfiniteQuery.refetch();
  };

  const handleClearInput = () => {
    setInputValue('');
    setValidationError(null);
    if (query !== '') void setQuery(null, { history: 'push' });
  };

  const hasQueryToShow = searchStatus.kind !== 'loading' && hasInputText;

  const poems: PoemsSearchSection = {
    results: poemResults,
    total: poemsTotal,
    isFetchingNextPage: poemsInfiniteQuery.isFetchingNextPage,
    onLoadMore: () => {
      void poemsInfiniteQuery.fetchNextPage();
    },
    hasNextPage: poemsInfiniteQuery.hasNextPage,
  };

  const poets: PoetsSearchSection = {
    results: poetResults,
    total: poetsTotal,
    isFetchingNextPage: poetsInfiniteQuery.isFetchingNextPage,
    loadMoreRef: poetsLoadMoreRef,
  };

  return {
    status: searchStatus,
    input: {
      inputValue,
      validationError,
      query,
    },
    sections: {
      poems,
      poets,
    },
    broader: broadening !== null && broaderTotal > 0 ? { broadening, total: broaderTotal } : null,
    flags: {
      isFilterPanelOpen,
      hasQueryToShow,
      hasCommittedQuery,
      hasInputText,
      hasFilters,
      isExact: exact,
      isRetrying: poemsInfiniteQuery.failureCount > 0 || poetsInfiniteQuery.failureCount > 0,
    },
    selection: {
      eras: selectedEras,
      meters: selectedMeters,
      themes: selectedThemes,
      rhymes: selectedRhymes,
      poemTypes: selectedPoemTypes,
      collections: selectedCollections,
      poets: selectedPoets,
    },
    poetName,
    handlers: {
      onInputChange: handleInputChange,
      onKeyDown: handleKeyDown,
      onInputBlur: handleInputBlur,
      onSearch: handleSearch,
      onErasChange: handleErasChange,
      onMetersChange: handleMetersChange,
      onThemesChange: handleThemesChange,
      onRhymesChange: handleRhymesChange,
      onPoemTypesChange: handlePoemTypesChange,
      onCollectionsChange: handleCollectionsChange,
      onPoetChange: handlePoetChange,
      onToggleFilters: handleToggleFilters,
      onToggleExact: handleToggleExact,
      onClearInput: handleClearInput,
      onRetry: handleRetry,
      onBroadenSearch: handleBroadenSearch,
    },
  };
}
