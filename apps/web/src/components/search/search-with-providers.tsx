'use client';

import {
  environmentManager,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { useLayoutEffect, useState } from 'react';

import { IslandErrorBoundary } from '@/components/island-error-boundary';
import { StateMessage } from '@/components/ui-extended/state-message';
import { MessagesProvider, useMessages } from '@/lib/i18n/messages-context';
import {
  REACT_QUERY_GC_TIME_MILLISECONDS,
  REACT_QUERY_STALE_TIME_MILLISECONDS,
} from '@/lib/lists/list-query-client';
import { isTransientNetworkError } from '@/lib/observability/is-transient-network-error';
import { reportError } from '@/lib/observability/report-error';

import { SearchContainer } from './search-container';

import type { SearchFilterOptions } from '@/lib/search/filter-options';
import type { Locale } from '@qafiyah/config';

const REACT_QUERY_RETRY_COUNT = 1;
const SEARCH_NETWORK_RETRY_COUNT = 3;
const SEARCH_RETRY_BASE_DELAY_MILLISECONDS = 500;
const SEARCH_RETRY_MAX_DELAY_MILLISECONDS = 4000;

export function SearchWithProviders({
  filterOptions,
  locale,
}: {
  readonly filterOptions: SearchFilterOptions;
  readonly locale?: Locale;
}) {
  const { errors } = useMessages(locale);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error, query) => {
            if (isTransientNetworkError(error)) {
              return;
            }
            reportError('search query failed', error, {
              feature: 'search',
              extra: { queryKey: query.queryKey },
            });
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: REACT_QUERY_STALE_TIME_MILLISECONDS,
            gcTime: environmentManager.isServer() ? Infinity : REACT_QUERY_GC_TIME_MILLISECONDS,
            refetchOnWindowFocus: false,
            refetchOnMount: false,
            refetchOnReconnect: false,
            retry: (failureCount, error) =>
              failureCount <=
              (isTransientNetworkError(error)
                ? SEARCH_NETWORK_RETRY_COUNT
                : REACT_QUERY_RETRY_COUNT),
            retryDelay: (attemptIndex) =>
              Math.min(
                SEARCH_RETRY_BASE_DELAY_MILLISECONDS * 2 ** attemptIndex,
                SEARCH_RETRY_MAX_DELAY_MILLISECONDS
              ),
          },
        },
      })
  );

  useLayoutEffect(() => {
    document.querySelector('#search-shell')?.remove();
  }, []);

  return (
    <MessagesProvider locale={locale}>
      <QueryClientProvider client={queryClient}>
        <IslandErrorBoundary
          feature="search"
          fallback={
            <StateMessage
              variant="error"
              text={errors.unexpected}
              locale={locale}
              action={{ label: errors.retry, onAction: () => window.location.reload() }}
            />
          }
        >
          <NuqsAdapter>
            <SearchContainer filterOptions={filterOptions} />
          </NuqsAdapter>
        </IslandErrorBoundary>
      </QueryClientProvider>
    </MessagesProvider>
  );
}
