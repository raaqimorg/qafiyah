import { localeQuery } from '@/lib/i18n/page';
import { poemUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, SITEMAP_POEMS_PER_SHARD, type Locale } from '@qafiyah/config';

import { isNotFoundStatus } from './api-error';
import { apiServer } from './client';
import { nthSlugPage, shardCount } from './sitemap';
import { apiFailure, getInLanguageOrNull, safeCall, unwrap } from './unwrap';

import type { Ok } from './types';
import type {
  CollectionSlug,
  EraSlug,
  MeterSlug,
  PoemSlug,
  PoetSlug,
  RhymeSlug,
  ThemeSlug,
} from '@/lib/api/brands';

export type Poem = Ok<'/poems/{slug}'>['data'];

export type PoemFilters = {
  readonly poet?: readonly PoetSlug[];
  readonly era?: readonly EraSlug[];
  readonly theme?: readonly ThemeSlug[];
  readonly meter?: readonly MeterSlug[];
  readonly rhyme?: readonly RhymeSlug[];
  readonly collection?: readonly CollectionSlug[];
};

export type PoemsList = Ok<'/poems'>;

export const getPoemCount = async (): Promise<number> =>
  (await unwrap(() => apiServer.GET('/poems/count'))).totalCount;

async function getPoemSlugsPage(
  cursor: string | undefined
): Promise<{ slugs: readonly string[]; nextCursor: string | null } | null> {
  const result = await safeCall(() =>
    apiServer.GET('/poems/slugs', { params: { query: cursor === undefined ? {} : { cursor } } })
  );
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return { slugs: result.data.data, nextCursor: result.data.nextCursor };
}

export async function getPoemSlugShard(
  page: number
): Promise<{ slugs: readonly string[]; nextCursor: string | null } | null> {
  if (page > shardCount(await getPoemCount(), SITEMAP_POEMS_PER_SHARD)) return null;
  return await nthSlugPage(getPoemSlugsPage, page);
}

export const getPoem = (slug: PoemSlug, locale: Locale = DEFAULT_LOCALE): Promise<Poem | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/poems/{slug}', { params: { path: { slug }, query: localeQuery(locale) } })
  );

export function movedPoemPath(requested: string, poem: Pick<Poem, 'slug'>): string | null {
  return poem.slug === requested ? null : poemUrl(poem.slug);
}

export async function listPoems(
  filters: PoemFilters,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<PoemsList | null> {
  const result = await safeCall(() =>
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
          ...localeQuery(locale),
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
