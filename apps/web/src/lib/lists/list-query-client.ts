import {
  environmentManager,
  keepPreviousData,
  QueryCache,
  QueryClient,
} from '@tanstack/react-query';

export const REACT_QUERY_STALE_TIME_MILLISECONDS = 2 * 24 * 60 * 60 * 1000;
export const REACT_QUERY_GC_TIME_MILLISECONDS = 3 * 24 * 60 * 60 * 1000;

export function createListQueryClient(loadPage: (url: string) => void): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (_error, query) => {
        const pageUrl = query.meta?.['pageUrl'];
        if (typeof pageUrl === 'string') loadPage(pageUrl);
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: REACT_QUERY_STALE_TIME_MILLISECONDS,
        gcTime: environmentManager.isServer() ? Infinity : REACT_QUERY_GC_TIME_MILLISECONDS,
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        placeholderData: keepPreviousData,
      },
    },
  });
}
