export function readCursor(url: URL): string | undefined {
  const raw = url.searchParams.get('cursor');
  return raw === null || raw === '' ? undefined : raw;
}

type Cursors = {
  readonly nextCursor: string | null;
  readonly previousCursor: string | null;
};

export type PaginationView = {
  readonly nextUrl: string | undefined;
  readonly prevUrl: string | undefined;
};

export function derivePagination(
  page: Cursors,
  makeUrl: (cursor: string) => string
): PaginationView {
  return {
    nextUrl: page.nextCursor === null ? undefined : makeUrl(page.nextCursor),
    prevUrl: page.previousCursor === null ? undefined : makeUrl(page.previousCursor),
  };
}

export function reachedFirstPage(cursor: string | undefined, page: Cursors): boolean {
  return cursor !== undefined && page.previousCursor === null;
}
