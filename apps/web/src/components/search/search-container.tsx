'use client';

import { ChevronDown, Filter, Search, Sparkles } from 'lucide-react';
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
import { HOME_SPACER, SEARCH_TOOLS } from '@/lib/constants/design-tokens';
import { type SearchFilterOptions } from '@/lib/constants/taxonomy-data';
import { searchTextDir } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { localized } from '@/lib/i18n/page';
import { feelingUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';
import { LOCALES, MAX_QUERY_LENGTH } from '@qafiyah/config';

import { broaderSearchSuggestion } from './broader-search';
import { ExactToggle, FilterBadges, Filters, FiltersButton } from './filters';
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

export function fetchingMoreAnnouncement(
  announcement: string,
  isFetchingMore: boolean,
  messages: Messages
): string {
  return isFetchingMore ? messages.search.searching : announcement;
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
          <p className={HOME_TITLE}>{text.currentHeaderTitle}</p>
          <div className="flex flex-col gap-4">
            <div className="w-full">
              <div className={SEARCH_FIELD.errorRow}></div>
              <div className="relative">
                <input
                  {...SEARCH_INPUT_ATTRIBUTES}
                  placeholder={text.poemsSearchPlaceholder}
                  aria-label={text.poemsSearchPlaceholder}
                  maxLength={MAX_QUERY_LENGTH}
                  dir={searchTextDir(messages.locale)}
                  readOnly
                  tabIndex={-1}
                  aria-hidden="true"
                  className={cn(inputVariants({ variant: 'underline' }), SEARCH_FIELD.input)}
                />
                <div
                  className={cn(
                    buttonVariants({ variant: 'subtle', size: 'icon' }),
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
                    buttonVariants({ variant: 'toggle', size: 'lg' }),
                    SEARCH_TOOLS.button
                  )}
                >
                  <Icon icon={Filter} />
                  <span>{text.filtersTitle}</span>
                  <Icon icon={ChevronDown} className="motion-safe:transition-transform" />
                </div>
                <a
                  href={localized(messages.locale, feelingUrl())}
                  tabIndex={-1}
                  aria-hidden="true"
                  className={cn(
                    buttonVariants({ variant: 'toggle', size: 'lg' }),
                    SEARCH_TOOLS.button
                  )}
                >
                  <Icon icon={Sparkles} className="text-highlight" />
                  <span>{text.feelingsLabel}</span>
                </a>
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
  const { input, status, sections, broader, flags, selection, handlers } = useSearch();
  const messages = useMessages();
  const text = messages.search;

  const poetsHeaderRef = useRef<HTMLHeadingElement>(null);
  const poemsHeaderRef = useRef<HTMLHeadingElement>(null);
  const pendingFocusRef = useRef(false);
  const prevQueryRef = useRef(input.query);

  useEffect(() => {
    if (input.query !== prevQueryRef.current) {
      prevQueryRef.current = input.query;
      pendingFocusRef.current = true;
    }
  }, [input.query]);

  useEffect(() => {
    if (status.kind === 'results' && pendingFocusRef.current) {
      pendingFocusRef.current = false;
      if (!shouldFocusResults(document.activeElement)) return;
      if (sections.poets.items.length > 0) {
        poetsHeaderRef.current?.focus();
      } else {
        poemsHeaderRef.current?.focus();
      }
    }
  }, [status.kind, sections.poets.items.length]);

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

  const announcement = fetchingMoreAnnouncement(
    getSearchAnnouncement({
      kind: status.kind,
      poets: sections.poets.total,
      poems: sections.poems.total,
      noResultsText,
      messages,
      isRetrying: flags.isRetrying,
    }),
    sections.poets.isFetchingMore || sections.poems.isFetchingMore,
    messages
  );

  const placeholder = flags.wantPoems ? text.poemsSearchPlaceholder : text.poetsSearchPlaceholder;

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
          <p className={HOME_TITLE}>{text.currentHeaderTitle}</p>
          <div role="search" aria-label={text.search} className="flex flex-col gap-4">
            <SearchInput
              placeholder={placeholder}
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
                  onToggle={handlers.onToggleFilters}
                  filtersVisible={flags.filtersVisible}
                />
                {flags.filtersVisible || flags.exactEnabled ? (
                  <ExactToggle enabled={flags.exactEnabled} onToggle={handlers.onToggleExact} />
                ) : (
                  <a
                    href={localized(messages.locale, feelingUrl())}
                    className={cn(
                      buttonVariants({ variant: 'toggle', size: 'lg' }),
                      SEARCH_TOOLS.button
                    )}
                  >
                    <Icon icon={Sparkles} className="text-highlight" />
                    <span>{text.feelingsLabel}</span>
                  </a>
                )}
              </div>

              <FilterBadges selection={selection} />
            </div>

            {flags.filtersVisible && (
              <Filters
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
                wantPoems={flags.wantPoems}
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
            ))
            .with({ kind: 'results' }, () => (
              <div className="flex flex-col gap-3">
                {flags.wantPoets && (
                  <SearchSection
                    title={text.poetsSectionTitle}
                    items={sections.poets.items}
                    resultText={poetsResultText}
                    isFetchingMore={sections.poets.isFetchingMore}
                    loadMoreRef={sections.poets.loadMoreRef}
                    layout="horizontal"
                    headingRef={poetsHeaderRef}
                  />
                )}

                {flags.wantPoems && (
                  <SearchSection
                    title={text.poemsSectionTitle}
                    items={sections.poems.items}
                    resultText={poemsResultText}
                    isFetchingMore={sections.poems.isFetchingMore}
                    layout="vertical"
                    onLoadMore={sections.poems.onLoadMore}
                    hasNextPage={sections.poems.hasNextPage}
                    headingRef={poemsHeaderRef}
                  />
                )}
              </div>
            ))
            .exhaustive()}
        </div>
      </div>
    </section>
  );
}
