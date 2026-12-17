import { localeParam } from '@/lib/i18n/locales';
import { poetUrl, type PoetUrlOptions } from '@/lib/urls';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import {
  apiFailure,
  callApi,
  cursorParam,
  fetchCursorPage,
  findInLocale,
  isNotFoundStatus,
} from './call-api';
import { apiServer } from './client';

import type { EraSlug, PoetSlug } from '@/lib/api/brands';
import type { Facets, Poet, PoetSitemapEntry, PoetSummaryPage } from '@/lib/api/schema-types';
import type { PoetFilterSelection } from '@/lib/poets/poet-filters';

export type PoetListParams = {
  readonly era?: EraSlug | undefined;
  readonly query?: string | undefined;
};

export function listPoets(
  cursor: string | undefined,
  params?: PoetListParams,
  locale: Locale = DEFAULT_LOCALE
): Promise<PoetSummaryPage | null> {
  return fetchCursorPage(cursor, () =>
    apiServer.GET('/poets', {
      params: {
        query: {
          ...cursorParam(cursor),
          ...(params?.era !== undefined && params.era !== '' ? { era: [params.era] } : {}),
          ...(params?.query !== undefined && params.query !== '' ? { query: params.query } : {}),
          ...localeParam(locale),
        },
      },
    })
  );
}

export async function listPoetSlugs(
  cursor: string | undefined
): Promise<{ slugs: readonly PoetSitemapEntry[]; nextCursor: string | null } | null> {
  const result = await callApi(() =>
    apiServer.GET('/poets/slugs', { params: { query: cursorParam(cursor) } })
  );
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return { slugs: result.data.data, nextCursor: result.data.nextCursor };
}

export const findPoet = (slug: PoetSlug, locale: Locale = DEFAULT_LOCALE): Promise<Poet | null> =>
  findInLocale(locale, () =>
    apiServer.GET('/poets/{slug}', { params: { path: { slug }, query: localeParam(locale) } })
  );

export const findPoetFacets = (
  slug: PoetSlug,
  selection: PoetFilterSelection,
  locale: Locale = DEFAULT_LOCALE
): Promise<Facets | null> =>
  findInLocale(locale, () =>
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

export function findKeptPoetPath(
  requested: string,
  poet: Pick<Poet, 'slug'>,
  opts: PoetUrlOptions
): string | null {
  return poet.slug === requested ? null : poetUrl(poet.slug, opts);
}
