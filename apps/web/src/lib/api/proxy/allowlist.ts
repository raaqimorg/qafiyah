type QueryRule = (query: URLSearchParams) => boolean;

const canTakeAnyQuery: QueryRule = () => true;

const hasOnePoet: QueryRule = (query) => query.getAll('poet').length === 1;

const PROXIED_PATHS = {
  search: canTakeAnyQuery,
  'poems/random': canTakeAnyQuery,
  poems: hasOnePoet,
  'poems/facets': hasOnePoet,
} as const satisfies Record<string, QueryRule>;

type ProxiedPath = keyof typeof PROXIED_PATHS;

const isProxiedPath = (path: string): path is ProxiedPath => Object.hasOwn(PROXIED_PATHS, path);

export function normalizeProxyPath(raw: string | undefined): string {
  return (raw ?? '').replace(/^\/+/u, '').replace(/\/+$/u, '');
}

export function findProxiedPath(
  raw: string | undefined,
  query: URLSearchParams
): ProxiedPath | undefined {
  const path = normalizeProxyPath(raw);
  return isProxiedPath(path) && PROXIED_PATHS[path](query) ? path : undefined;
}
