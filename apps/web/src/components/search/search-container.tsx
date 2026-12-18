'use client';

import { ChevronDown, Filter, Search } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { match } from 'ts-pattern';

import {
  getNoResultsText,
  getSearchAnnouncement,
  noResultsString,
  getSectionResultText,
} from '@/components/search/search-format';
import { useSearch } from '@/components/search/use-search';
import {
  SEARCH_FIELD,
  SEARCH_INPUT_ATTRIBUTES,
  SearchInput,
} from '@/components/ui-extended/search-input';
import { StateMessage } from '@/components/ui-extended/state-message';
import { buttonVariants } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { inputVariants } from '@/components/ui/input';
import { cn } from '@/lib/class-names';
import { searchTextDirection } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { type SearchFilterOptions } from '@/lib/search/filter-options';
import { HOME_SPACER, SEARCH_TOOLS } from '@/styles/design-tokens';
import { LOCALES, MAX_SEARCH_QUERY_LENGTH } from '@qafiyah/config';

import { broaderSearchSuggestion } from './broader-search';
import {
  ExactToggle,
  FilterBadges,
  FiltersButton,
  isExactToggleShown,
  SearchFilters,
} from './filters';
import { SearchSection } from './sections';

import type { NoResultsParts } from './search-format';
import type { Messages } from '@/lib/i18n/messages/types';

const HOME_TITLE =
  'flex items-center justify-center py-2 text-center text-display font-poem wrap-anywhere text-text';

export function shouldFocusResults(
  active: { readonly tagName: string; readonly type?: string } | null
): boolean {
  if (active === null || active.tagName === 'BODY') return true;
  return active.tagName === 'INPUT' && active.type === 'search';
}

export function resultsFocusTarget(
  kind: string,
  poetCount: number
): 'poets' | 'poems' | 'empty' | null {
  if (kind === 'empty') return 'empty';
  if (kind !== 'results') return null;
  return poetCount > 0 ? 'poets' : 'poems';
}

function NoResultsMessage({ parts }: { readonly parts: NoResultsParts }) {
  if (!parts.isArabic) return noResultsString(parts);
  return (
    <>
      {parts.before}
      <bdi lang="ar" dir="rtl">
        {parts.query}
      </bdi>
      {parts.after}
    </>
  );
}

export function SearchShell({ messages }: { readonly messages: Messages }) {
  const text = messages.search;
  return (
    <section className="mx-auto flex w-full max-w-(--container-reading) flex-col justify-start pb-24">
      <div className={HOME_SPACER.idle}></div>
      <div className="flex w-full flex-col gap-4 md:gap-6" dir={LOCALES[messages.locale].dir}>
        <div className="flex flex-col gap-10 md:gap-16">
          <h1 className="sr-only">{messages.siteName}</h1>
          <p className={HOME_TITLE}>{messages.tagline}</p>
          <div className="flex flex-col gap-4">
            <div className="w-full">
              <div className={SEARCH_FIELD.errorRow}></div>
              <div className="relative">
                <input
                  {...SEARCH_INPUT_ATTRIBUTES}
                  placeholder={text.poemsSearchPlaceholder}
                  aria-label={text.poemsSearchPlaceholder}
                  maxLength={MAX_SEARCH_QUERY_LENGTH}
                  dir={searchTextDirection(messages.locale)}
                  readOnly
                  tabIndex={-1}
                  aria-hidden="true"
                  className={cn(inputVariants({ variant: 'underline' }), SEARCH_FIELD.input)}
                />
                <div
                  className={cn(
                    buttonVariants({ variant: 'plain', size: 'icon' }),
                    SEARCH_FIELD.start
                  )}
                  aria-hidden="true"
                >
                  <Icon icon={Search} />
                </div>
              </div>
            </div>
            <div className={SEARCH_TOOLS.row}>
              <div className={SEARCH_TOOLS.group}>
                <div
                  aria-hidden="true"
                  className={cn(
                    buttonVariants({ variant: 'toggle', size: 'lg', wrap: true }),
                    SEARCH_TOOLS.button
                  )}
                >
                  <Icon icon={Filter} />
                  <span>{text.filtersTitle}</span>
                  <Icon icon={ChevronDown} className="motion-safe:transition-transform" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function SearchContainer({
  filterOptions,
}: {
  readonly filterOptions: SearchFilterOptions;
}) {
  const { input, status, sections, broader, flags, selection, poetNames, handlers } = useSearch();
  const messages = useMessages();
  const text = messages.search;

  const poetsHeadingRef = useRef<HTMLHeadingElement>(null);
  const poemsHeadingRef = useRef<HTMLHeadingElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef(false);
  const previousQueryRef = useRef(input.query);
  const revealFiltersRef = useRef(false);

  useEffect(() => {
    if (!flags.isFilterPanelOpen || !revealFiltersRef.current) return;
    revealFiltersRef.current = false;
    document.querySelector('#search-filters')?.scrollIntoView({ block: 'nearest' });
  }, [flags.isFilterPanelOpen]);

  useEffect(() => {
    if (input.query !== previousQueryRef.current) {
      previousQueryRef.current = input.query;
      pendingFocusRef.current = true;
    }
  }, [input.query]);

  useEffect(() => {
    const target = resultsFocusTarget(status.kind, sections.poets.results.length);
    if (target === null || !pendingFocusRef.current) return;
    pendingFocusRef.current = false;
    if (!shouldFocusResults(document.activeElement)) return;
    const refs = { poets: poetsHeadingRef, poems: poemsHeadingRef, empty: emptyRef };
    refs[target].current?.focus();
  }, [status.kind, sections.poets.results.length]);

  const noResults = getNoResultsText({
    hasCommittedQuery: flags.hasCommittedQuery,
    query: input.query,
    messages,
  });

  const noResultsText = noResultsString(noResults);

  const suggestion =
    broader === null
      ? undefined
      : {
          ...broaderSearchSuggestion(broader.broadening, broader.total, messages),
          onAction: handlers.onBroadenSearch,
        };

  const poemsResultText = getSectionResultText({ count: sections.poems.total, messages });
  const poetsResultText = getSectionResultText({ count: sections.poets.total, messages });

  const announcement = getSearchAnnouncement({
    kind: status.kind,
    poetCount: sections.poets.total,
    poemCount: sections.poems.total,
    noResultsText,
    messages,
    isRetrying: flags.isRetrying,
  });

  return (
    <section className="mx-auto flex w-full max-w-(--container-reading) flex-col justify-start pb-24">
      <div
        className={cn(
          'w-full motion-safe:transition-[height] motion-safe:duration-base',
          status.kind === 'idle' ? HOME_SPACER.idle : HOME_SPACER.results
        )}
      ></div>

      <div className="flex w-full flex-col gap-4 md:gap-6" dir={LOCALES[messages.locale].dir}>
        <div className="flex flex-col gap-10 md:gap-16">
          <h1 className="sr-only">{messages.siteName}</h1>
          <p className={HOME_TITLE}>{messages.tagline}</p>
          <div role="search" aria-label={text.search} className="flex flex-col gap-4">
            <SearchInput
              placeholder={text.poemsSearchPlaceholder}
              searchLabel={text.search}
              clearLabel={messages.poets.clearSearch}
              inputValue={input.inputValue}
              validationError={input.validationError}
              onKeyDown={handlers.onKeyDown}
              onInputChange={handlers.onInputChange}
              onInputBlur={handlers.onInputBlur}
              onClearInput={handlers.onClearInput}
              onSearch={handlers.onSearch}
              hasQueryToShow={flags.hasQueryToShow}
            />
            <div className={SEARCH_TOOLS.row}>
              <div className={SEARCH_TOOLS.group}>
                <FiltersButton
                  onToggle={() => {
                    revealFiltersRef.current = !flags.isFilterPanelOpen;
                    handlers.onToggleFilters();
                  }}
                  isPanelOpen={flags.isFilterPanelOpen}
                />
                {isExactToggleShown(flags) && (
                  <ExactToggle isExact={flags.isExact} onToggle={handlers.onToggleExact} />
                )}
              </div>

              <FilterBadges selection={selection} />
            </div>

            {flags.isFilterPanelOpen && (
              <SearchFilters
                poet={{
                  selected: selection.poets,
                  names: poetNames,
                  onChange: handlers.onPoetsChange,
                }}
                filters={{
                  eras: {
                    selected: selection.eras,
                    options: filterOptions.eras,
                    onChange: handlers.onErasChange,
                  },
                  meters: {
                    selected: selection.meters,
                    options: filterOptions.meters,
                    onChange: handlers.onMetersChange,
                  },
                  poemTypes: {
                    selected: selection.poemTypes,
                    options: filterOptions.poemTypes,
                    onChange: handlers.onPoemTypesChange,
                  },
                  themes: {
                    selected: selection.themes,
                    options: filterOptions.themes,
                    onChange: handlers.onThemesChange,
                  },
                  rhymes: {
                    selected: selection.rhymes,
                    options: filterOptions.rhymes,
                    onChange: handlers.onRhymesChange,
                  },
                  collections: {
                    selected: selection.collections,
                    options: filterOptions.collections,
                    onChange: handlers.onCollectionsChange,
                  },
                }}
              />
            )}
          </div>
        </div>

        <p role="status" className="sr-only">
          {status.kind === 'empty' ? <NoResultsMessage parts={noResults} /> : announcement}
        </p>
        <div>
          {match(status)
            .with({ kind: 'idle' }, () => null)
            .with({ kind: 'loading' }, () => (
              <StateMessage
                variant="loading"
                text={text.searching}
                detail={flags.isRetrying ? text.stillTrying : undefined}
              />
            ))
            .with({ kind: 'error' }, () => (
              <StateMessage
                variant="error"
                text={messages.errors.unexpected}
                action={{ label: messages.errors.retry, onAction: handlers.onRetry }}
              />
            ))
            .with({ kind: 'empty' }, () => (
              <div ref={emptyRef} tabIndex={-1} className="focus:outline-none">
                <StateMessage
                  variant="empty"
                  text={<NoResultsMessage parts={noResults} />}
                  detail={suggestion?.text}
                  action={
                    suggestion === undefined
                      ? undefined
                      : { label: suggestion.actionLabel, onAction: suggestion.onAction }
                  }
                />
              </div>
            ))
            .with({ kind: 'results' }, () => (
              <div className="flex flex-col gap-3">
                <SearchSection
                  title={text.poetsSectionTitle}
                  results={sections.poets.results}
                  resultText={poetsResultText}
                  isFetchingNextPage={sections.poets.isFetchingNextPage}
                  loadMoreRef={sections.poets.loadMoreRef}
                  layout="horizontal"
                  headingRef={poetsHeadingRef}
                />

                <SearchSection
                  title={text.poemsSectionTitle}
                  results={sections.poems.results}
                  resultText={poemsResultText}
                  isFetchingNextPage={sections.poems.isFetchingNextPage}
                  layout="vertical"
                  onLoadMore={sections.poems.onLoadMore}
                  hasNextPage={sections.poems.hasNextPage}
                  headingRef={poemsHeadingRef}
                />
              </div>
            ))
            .exhaustive()}
        </div>
      </div>
    </section>
  );
}
