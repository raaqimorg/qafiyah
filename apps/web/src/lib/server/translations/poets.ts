import { apiServer } from '../client';
import { getOrNull, getPageOrNull, unwrap } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLocale } from '@/lib/i18n/locales';

export type TranslatedPoet = Ok<'/translations/{locale}/poets/{slug}'>['data'];
export type TranslatedPoetsPage = Ok<'/translations/{locale}/poets'>;
export type TranslatedSlugEntry = Ok<'/translations/{locale}/poets/slugs'>['data'][number];

export const translatedPoet = (
  locale: TranslatedLocale,
  slug: string
): Promise<TranslatedPoet | null> =>
  getOrNull(() =>
    apiServer.GET('/translations/{locale}/poets/{slug}', { params: { path: { locale, slug } } })
  );

export const translatedPoets = (
  locale: TranslatedLocale,
  era: string | undefined,
  cursor: string | undefined
): Promise<TranslatedPoetsPage | null> =>
  getPageOrNull(
    () =>
      apiServer.GET('/translations/{locale}/poets', {
        params: {
          path: { locale },
          query: {
            ...(era === undefined ? {} : { era }),
            ...(cursor === undefined ? {} : { cursor }),
          },
        },
      }),
    cursor
  );

export const translatedPoetSlugs = (
  locale: TranslatedLocale
): Promise<readonly TranslatedSlugEntry[]> =>
  unwrap(() =>
    apiServer.GET('/translations/{locale}/poets/slugs', { params: { path: { locale } } })
  );
