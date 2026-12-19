export function readCursor(url: URL): string | undefined {
  const raw = url.searchParams.get('cursor');
  return raw === null || raw === '' ? undefined : raw;
}

type Cursors = {
  readonly nextCursor: string | null;
  readonly previousCursor: string | null;
};

type NumberedCursors = Cursors & { readonly pageNumber: number | null };

export function pageNumberOf(page: NumberedCursors): number {
  return page.pageNumber ?? 1;
}

export type PaginationView = {
  readonly nextUrl: string | undefined;
  readonly previousUrl: string | undefined;
};

export function derivePagination(
  page: Cursors,
  pageNumber: number,
  buildUrl: (cursor: string | undefined) => string
): PaginationView {
  const previousIsFirst = pageNumber === 2;
  return {
    nextUrl: page.nextCursor === null ? undefined : buildUrl(page.nextCursor),
    previousUrl:
      page.previousCursor === null
        ? undefined
        : buildUrl(previousIsFirst ? undefined : page.previousCursor),
  };
}

export function hasReachedFirstPage(cursor: string | undefined, page: Cursors): boolean {
  return cursor !== undefined && page.previousCursor === null;
}
