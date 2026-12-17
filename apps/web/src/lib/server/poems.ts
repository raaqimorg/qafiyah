import { localeParam } from '@/lib/i18n/locales';
import { poemUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, POEM_SLUGS_PER_PAGE, type Locale } from '@qafiyah/config';

import { apiFailure, findInLocale, isNotFoundStatus, callApi, unwrap } from './call-api';
import { apiServer } from './client';
import { nthSlugPage, countPages } from './sitemap/slug-pages';

import type {
  CollectionSlug,
  EraSlug,
  MeterSlug,
  PoemSlug,
  PoetSlug,
  RhymeSlug,
  ThemeSlug,
} from '@/lib/api/brands';
import type { Poem, PoemSummaryPage } from '@/lib/api/schema-types';

export type PoemFilters = {
  readonly poet?: readonly PoetSlug[];
  readonly era?: readonly EraSlug[];
  readonly theme?: readonly ThemeSlug[];
  readonly meter?: readonly MeterSlug[];
  readonly rhyme?: readonly RhymeSlug[];
  readonly collection?: readonly CollectionSlug[];
};

export const countPoems = async (): Promise<number> =>
  (await unwrap(() => apiServer.GET('/poems/count'))).totalCount;

async function listPoemSlugs(
  cursor: string | undefined
): Promise<{ slugs: readonly string[]; nextCursor: string | null } | null> {
  const result = await callApi(() =>
    apiServer.GET('/poems/slugs', { params: { query: cursor === undefined ? {} : { cursor } } })
  );
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return { slugs: result.data.data, nextCursor: result.data.nextCursor };
}

export async function findPoemSlugPage(
  pageNumber: number
): Promise<{ slugs: readonly string[]; nextCursor: string | null } | null> {
  if (pageNumber > countPages(await countPoems(), POEM_SLUGS_PER_PAGE)) return null;
  return await nthSlugPage(listPoemSlugs, pageNumber);
}

export const findPoem = (slug: PoemSlug, locale: Locale = DEFAULT_LOCALE): Promise<Poem | null> =>
  findInLocale(locale, () =>
    apiServer.GET('/poems/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );

export function findKeptPoemPath(requested: string, poem: Pick<Poem, 'slug'>): string | null {
  return poem.slug === requested ? null : poemUrl(poem.slug);
}

export async function listPoems(
  filters: PoemFilters,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<PoemSummaryPage | null> {
  const result = await callApi(() =>
    apiServer.GET('/poems', {
      params: {
        query: {
          ...(cursor === undefined ? {} : { cursor }),
          poet: [...(filters.poet ?? [])],
          era: [...(filters.era ?? [])],
          theme: [...(filters.theme ?? [])],
          meter: [...(filters.meter ?? [])],
          rhyme: [...(filters.rhyme ?? [])],
          collection: [...(filters.collection ?? [])],
          ...localeParam(locale),
        },
      },
    })
  );
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  if (cursor !== undefined && result.data.data.length === 0) return null;
  return result.data;
}
