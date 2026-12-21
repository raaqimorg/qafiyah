import { isTermSlug } from '@/lib/urls';
import { MAX_FILTER_VALUE_COUNT } from '@qafiyah/config';

const CURSOR_SHAPE = /^[A-Za-z0-9_-]{1,512}$/u;

export function hasMalformedListParams(url: URL, termNames: readonly string[] = []): boolean {
  const cursor = url.searchParams.get('cursor');
  if (cursor !== null && cursor !== '' && !CURSOR_SHAPE.test(cursor)) return true;
  return termNames.some((name) => {
    const values = url.searchParams.getAll(name).filter((value) => value.trim() !== '');
    return (
      values.length > MAX_FILTER_VALUE_COUNT || values.some((value) => !isTermSlug(value.trim()))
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

type CountedPage = Cursors & {
  readonly data: readonly unknown[];
  readonly totalCount: number;
};

export function pageCursorOf(
  cursor: string | undefined,
  page: { readonly cursor: string | null }
): string | undefined {
  return page.cursor ?? cursor;
}

export function pageNumberOf(page: NumberedCursors): number {
  return page.pageNumber ?? 1;
}

export type PaginationView = {
  readonly nextUrl: string | undefined;
  readonly previousUrl: string | undefined;
  readonly pageNumber: number;
  readonly pageCount: number;
};

function countPages(page: CountedPage, pageNumber: number): number {
  if (page.nextCursor === null || page.data.length === 0) return pageNumber;
  return Math.max(pageNumber + 1, Math.ceil(page.totalCount / page.data.length));
}

export function derivePagination(
  page: CountedPage,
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
    pageNumber,
    pageCount: countPages(page, pageNumber),
  };
}

export function hasReachedFirstPage(cursor: string | undefined, page: Cursors): boolean {
  return cursor !== undefined && page.previousCursor === null;
}

export function redirectsToFirstPage(cursor: string | undefined, page: NumberedCursors): boolean {
  return hasReachedFirstPage(cursor, page) || (cursor !== undefined && page.pageNumber === null);
}
