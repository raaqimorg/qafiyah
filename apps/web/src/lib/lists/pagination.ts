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
  readonly previousUrl: string | undefined;
};

export function derivePagination(
  page: Cursors,
  buildUrl: (cursor: string) => string
): PaginationView {
  return {
    nextUrl: page.nextCursor === null ? undefined : buildUrl(page.nextCursor),
    previousUrl: page.previousCursor === null ? undefined : buildUrl(page.previousCursor),
  };
}

export function hasReachedFirstPage(cursor: string | undefined, page: Cursors): boolean {
  return cursor !== undefined && page.previousCursor === null;
}
