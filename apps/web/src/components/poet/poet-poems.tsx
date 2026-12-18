import { QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen } from 'lucide-react';
import { useQueryStates } from 'nuqs';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { useEffect, useState } from 'react';

import { CardList } from '@/components/card-list';
import { isPlainClick } from '@/components/is-plain-click';
import { IslandErrorBoundary } from '@/components/island-error-boundary';
import { PoetPoemFilters } from '@/components/poet/poet-poem-filters';
import { Pagination } from '@/components/previous-next';
import { StateMessage } from '@/components/ui-extended/state-message';
import { usePageviewCapture } from '@/components/use-pageview-capture';
import { apiBrowser } from '@/lib/api/browser-client';
import { localeParam, pathForLocale } from '@/lib/i18n/locales';
import { MessagesProvider, useMessages } from '@/lib/i18n/messages-context';
import { createListQueryClient } from '@/lib/lists/list-query-client';
import { scrollToList } from '@/lib/lists/list-scroll';
import { derivePagination, hasReachedFirstPage } from '@/lib/lists/pagination';
import {
  canonicalPoetFilters,
  hasPoetFilters,
  type PoetFilterSelection,
} from '@/lib/poets/poet-filters';
import {
  canonicalPoetSearch,
  loadPoetSearchParams,
  poetSearchParsers,
  type PoetSearchValues,
  serializePoetSearch,
} from '@/lib/poets/poet-search-params';
import { poemCards } from '@/lib/seo/poets-page';
import { poetUrl } from '@/lib/urls';

import type { PoemSummaryPage, Facets } from '@/lib/api/schema-types';
import type { Locale } from '@qafiyah/config';
import type { QueryClient } from '@tanstack/react-query';
import type React from 'react';

type PoetListState = {
  readonly filters: PoetFilterSelection;
  readonly cursor: string | undefined;
};

const POEM_LIST_ID = 'poet-poems';

function toListState({ meter, rhyme, theme, cursor }: PoetSearchValues): PoetListState {
  return { filters: { meter, rhyme, theme }, cursor: cursor ?? undefined };
}

type Props = {
  readonly poetSlug: string;
  readonly serverSearch: string;
  readonly poems: PoemSummaryPage;
  readonly facets: Facets | undefined;
  readonly locale?: Locale | undefined;
};

const poemsKey = (slug: string, { filters, cursor }: PoetListState) =>
  ['poet-poems', slug, filters, cursor] as const;
const facetsKey = (slug: string, { filters }: PoetListState) =>
  ['poet-facets', slug, filters] as const;

async function fetchPoems(
  slug: string,
  { filters, cursor }: PoetListState,
  locale: Locale
): Promise<PoemSummaryPage> {
  const { data, response } = await apiBrowser.GET('/poems', {
    params: {
      query: {
        poet: [slug],
        meter: [...filters.meter],
        rhyme: [...filters.rhyme],
        theme: [...filters.theme],
        ...(cursor === undefined ? {} : { cursor }),
        ...localeParam(locale),
      },
    },
  });
  if (data === undefined) throw new Error(`poems request failed with HTTP ${response.status}`);
  return data;
}

async function fetchFacets(
  slug: string,
  { filters }: PoetListState,
  locale: Locale
): Promise<Facets> {
  const { data, response } = await apiBrowser.GET('/poems/facets', {
    params: {
      query: {
        poet: slug,
        meter: [...filters.meter],
        rhyme: [...filters.rhyme],
        theme: [...filters.theme],
        ...localeParam(locale),
      },
    },
  });
  if (data === undefined) throw new Error(`facets request failed with HTTP ${response.status}`);
  return data.data;
}

function canFilter(facets: Facets | undefined, isFiltered: boolean): facets is Facets {
  return (
    facets !== undefined &&
    (isFiltered ||
      [facets.meters, facets.rhymes, facets.themes].some((entries) => entries.length > 1))
  );
}

function PoetPoemsList({ poetSlug, facets: serverFacets }: Props) {
  const messages = useMessages();
  const { locale } = messages;
  const [params, setParams] = useQueryStates(poetSearchParsers, { history: 'push' });
  const queryClient = useQueryClient();
  const capturePageview = usePageviewCapture();
  const state = toListState(params);
  const pageNumber = state.cursor === undefined ? 1 : (params.page ?? 1);
  const pageUrl = pathForLocale(
    locale,
    poetUrl(poetSlug, { ...state.filters, cursor: state.cursor, page: pageNumber })
  );

  const applyPoetSearch = async (requested: PoetSearchValues): Promise<boolean> => {
    const filters = canonicalPoetFilters(requested);
    const next = {
      ...requested,
      meter: [...filters.meter],
      rhyme: [...filters.rhyme],
      theme: [...filters.theme],
    };
    if (serializePoetSearch(next) === serializePoetSearch(params)) return false;
    await setParams(next);
    capturePageview();
    return true;
  };

  const followLink = async (event: React.MouseEvent<HTMLAnchorElement>): Promise<boolean> => {
    if (!isPlainClick(event)) return false;
    event.preventDefault();
    return await applyPoetSearch(loadPoetSearchParams(new URL(event.currentTarget.href)));
  };

  const handleLinkClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    void followLink(event);
  };

  const followPageLink = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!(await followLink(event))) return;
    const list = document.querySelector<HTMLElement>(`#${POEM_LIST_ID}`);
    if (list !== null) scrollToList(list);
  };

  const handlePageLinkClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    void followPageLink(event);
  };

  const poemsQuery = useQuery({
    queryKey: poemsKey(poetSlug, state),
    queryFn: () => fetchPoems(poetSlug, state, locale),
    meta: { pageUrl },
  });
  const facetsQuery = useQuery({
    queryKey: facetsKey(poetSlug, state),
    queryFn: () => fetchFacets(poetSlug, state, locale),
    meta: { pageUrl },
    enabled: serverFacets !== undefined,
  });

  const poems = poemsQuery.data;
  const firstPage =
    poems !== undefined && !poemsQuery.isPlaceholderData && hasReachedFirstPage(state.cursor, poems)
      ? poems
      : undefined;
  const { filters } = state;
  useEffect(() => {
    if (firstPage === undefined) return;
    queryClient.setQueryData(poemsKey(poetSlug, { filters, cursor: undefined }), firstPage);
    void setParams({ cursor: null, page: null }, { history: 'replace' });
  }, [firstPage, filters, poetSlug, queryClient, setParams]);

  if (poems === undefined) return null;

  const isFiltered = hasPoetFilters(state.filters);
  const facets = facetsQuery.data;
  const isBusy = poemsQuery.isPlaceholderData || facetsQuery.isPlaceholderData;
  const pagination = derivePagination(poems, pageNumber, (cursor, page) =>
    pathForLocale(locale, poetUrl(poetSlug, { ...state.filters, cursor, page }))
  );

  const countText = messages.count('poems', poems.totalCount);
  const emptyText = isFiltered ? messages.poets.noMatchingPoems : messages.poets.noPoems;

  const handleApply = (next: PoetFilterSelection) => {
    void applyPoetSearch({
      meter: [...next.meter],
      rhyme: [...next.rhyme],
      theme: [...next.theme],
      cursor: null,
      page: null,
    });
  };

  return (
    <>
      {canFilter(facets, isFiltered) && (
        <div className="flex w-full flex-col gap-3">
          <PoetPoemFilters
            facets={facets}
            selected={state.filters}
            clearHref={pathForLocale(locale, poetUrl(poetSlug))}
            onApply={handleApply}
            onClearClick={handleLinkClick}
          />
          {isFiltered && poems.totalCount > 0 && (
            <p className="text-micro text-text-subtle">{countText}</p>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {poems.totalCount > 0 ? countText : emptyText}
      </p>
      <CardList
        items={poemCards(poems.data, locale)}
        emptyText={emptyText}
        emptyIcon={isFiltered ? undefined : BookOpen}
        isBusy={isBusy}
        id={POEM_LIST_ID}
      />
      <Pagination {...pagination} onLinkClick={handlePageLinkClick} />
    </>
  );
}

function seededClient({ poetSlug, serverSearch, poems, facets }: Props): QueryClient {
  const client = createListQueryClient((url) => window.location.assign(url));
  const state = toListState(loadPoetSearchParams(serverSearch));
  client.setQueryData(poemsKey(poetSlug, state), poems);
  if (facets !== undefined) client.setQueryData(facetsKey(poetSlug, state), facets);
  return client;
}

function PoetPoemsFailure({ locale }: { readonly locale: Props['locale'] }) {
  const { errors } = useMessages();
  return (
    <StateMessage
      variant="error"
      text={errors.unexpected}
      locale={locale}
      action={{ label: errors.retry, onAction: () => window.location.reload() }}
    />
  );
}

export function PoetPoems(props: Props) {
  const [queryClient] = useState(() => seededClient(props));
  return (
    <MessagesProvider locale={props.locale}>
      <IslandErrorBoundary
        feature="poet-poems"
        fallback={<PoetPoemsFailure locale={props.locale} />}
      >
        <QueryClientProvider client={queryClient}>
          <NuqsAdapter
            serverSearch={props.serverSearch}
            processUrlSearchParams={canonicalPoetSearch}
          >
            <PoetPoemsList {...props} />
          </NuqsAdapter>
        </QueryClientProvider>
      </IslandErrorBoundary>
    </MessagesProvider>
  );
}
