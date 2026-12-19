const POSITIVE_INTEGER_REGEX = /^[1-9]\d*$/;

export function parsePageParam(raw: string | undefined): number | null {
  if (raw === undefined || !POSITIVE_INTEGER_REGEX.test(raw)) return null;
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 ? page : null;
}

export function countPages(totalCount: number, perPage: number): number {
  return Math.max(1, Math.ceil(totalCount / perPage));
}

type SlugPage<T> = { readonly slugs: readonly T[]; readonly nextCursor: string | null };

type FetchSlugPage<T> = (cursor: string | undefined) => Promise<SlugPage<T> | null>;

export type PageCursors = Map<number, string>;

export async function nthSlugPage<T>(
  fetchPage: FetchSlugPage<T>,
  n: number,
  cursors: PageCursors = new Map()
): Promise<SlugPage<T> | null> {
  let index = n;
  while (index > 1 && !cursors.has(index)) index -= 1;
  let page = await fetchPage(cursors.get(index));
  for (; index < n && page !== null; index += 1) {
    if (page.nextCursor === null) return null;
    cursors.set(index + 1, page.nextCursor);
    page = await fetchPage(page.nextCursor);
  }
  return page;
}

export async function collectPagedSlugs<T>(fetchPage: FetchSlugPage<T>): Promise<T[]> {
  const slugs: T[] = [];
  let page = await fetchPage(undefined);
  while (page !== null) {
    slugs.push(...page.slugs);
    page = page.nextCursor === null ? null : await fetchPage(page.nextCursor);
  }
  return slugs;
}
