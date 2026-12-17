import { localeParam } from '@/lib/i18n/locales';
import { poetUrl, type PoetUrlOptions } from '@/lib/urls';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { isNotFoundStatus } from './api-error';
import { apiServer } from './client';
import { apiFailure, getInLanguageOrNull, safeCall } from './unwrap';

import type { Ok } from './types';
import type { EraSlug, PoetSlug } from '@/lib/api/brands';
import type { PoetFilterSelection } from '@/lib/poets/poet-filters';

export type PoetsList = Ok<'/poets'>;
export type Poet = Ok<'/poets/{slug}'>['data'];

export async function getPoetsPage(
  cursor: string | undefined,
  opts?: { readonly era?: EraSlug | undefined; readonly query?: string | undefined },
  locale: Locale = DEFAULT_LOCALE
): Promise<PoetsList | null> {
  const result = await safeCall(() =>
    apiServer.GET('/poets', {
      params: {
        query: {
          ...(cursor === undefined ? {} : { cursor }),
          ...(opts?.era !== undefined && opts.era !== '' ? { era: opts.era } : {}),
          ...(opts?.query !== undefined && opts.query !== '' ? { query: opts.query } : {}),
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

export type PoetSitemapEntry = Ok<'/poets/slugs'>['data'][number];

export async function getPoetSlugsPage(
  cursor: string | undefined
): Promise<{ slugs: readonly PoetSitemapEntry[]; nextCursor: string | null } | null> {
  const result = await safeCall(() =>
    apiServer.GET('/poets/slugs', { params: { query: cursor === undefined ? {} : { cursor } } })
  );
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return { slugs: result.data.data, nextCursor: result.data.nextCursor };
}

export const getPoet = (slug: PoetSlug, locale: Locale = DEFAULT_LOCALE): Promise<Poet | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/poets/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );

export type PoetFacets = Ok<'/poems/facets'>['data'];

export const getPoetFacets = (
  slug: PoetSlug,
  selection: PoetFilterSelection,
  locale: Locale = DEFAULT_LOCALE
): Promise<PoetFacets | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/poems/facets', {
      params: {
        query: {
          poet: slug,
          meter: [...selection.meter],
          rhyme: [...selection.rhyme],
          theme: [...selection.theme],
          ...localeParam(locale),
        },
      },
    })
  );

export function movedPoetPath(
  requested: string,
  poet: Pick<Poet, 'slug'>,
  opts: PoetUrlOptions
): string | null {
  return poet.slug === requested ? null : poetUrl(poet.slug, opts);
}
