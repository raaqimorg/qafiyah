const PAGE_NUMBER = /^[1-9][0-9]{0,5}$/u;

export function readCursor(url: URL): string | undefined {
  const raw = url.searchParams.get('cursor');
  return raw === null || raw === '' ? undefined : raw;
}

export function readPageNumber(url: URL, cursor: string | undefined): number {
  const raw = url.searchParams.get('page');
  return cursor !== undefined && raw !== null && PAGE_NUMBER.test(raw) ? Number(raw) : 1;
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
  pageNumber: number,
  buildUrl: (cursor: string | undefined, pageNumber: number) => string
): PaginationView {
  const previousIsFirst = pageNumber <= 2;
  return {
    nextUrl: page.nextCursor === null ? undefined : buildUrl(page.nextCursor, pageNumber + 1),
    previousUrl:
      page.previousCursor === null
        ? undefined
        : buildUrl(previousIsFirst ? undefined : page.previousCursor, pageNumber - 1),
  };
}

export function hasReachedFirstPage(cursor: string | undefined, page: Cursors): boolean {
  return cursor !== undefined && page.previousCursor === null;
}
