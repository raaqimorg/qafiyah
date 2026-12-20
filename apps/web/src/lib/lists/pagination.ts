import { MAX_FILTER_VALUE_COUNT } from '@qafiyah/config';

const CURSOR_SHAPE = /^[A-Za-z0-9_-]{1,512}$/u;
const TERM_SLUG_SHAPE = /^[a-z][a-z-]{0,63}$/u;

export function hasMalformedListParams(url: URL, termNames: readonly string[] = []): boolean {
  const cursor = url.searchParams.get('cursor');
  if (cursor !== null && cursor !== '' && !CURSOR_SHAPE.test(cursor)) return true;
  return termNames.some((name) => {
    const values = url.searchParams.getAll(name).filter((value) => value.trim() !== '');
    return (
      values.length > MAX_FILTER_VALUE_COUNT ||
      values.some((value) => !TERM_SLUG_SHAPE.test(value.trim()))
    );
  });
}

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

export function redirectsToFirstPage(cursor: string | undefined, page: NumberedCursors): boolean {
  return hasReachedFirstPage(cursor, page) || (cursor !== undefined && page.pageNumber === null);
}
