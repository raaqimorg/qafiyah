import { apiServer } from '../client';
import { getOrNull, getPageOrNull, unwrap } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLocale } from '@/lib/i18n/locales';

export type TranslatedEnding = Ok<'/translations/{locale}/words'>['data'][number];
export type TranslatedEndingDetail = Ok<'/translations/{locale}/words/{slug}'>['data'];
export type GlossedWordsPage = Ok<'/translations/{locale}/words/{slug}/words'>;
export type TranslatedEndingSlug = Ok<'/translations/{locale}/words/slugs'>['data'][number];

export const translatedEndings = (locale: TranslatedLocale): Promise<readonly TranslatedEnding[]> =>
  unwrap(() => apiServer.GET('/translations/{locale}/words', { params: { path: { locale } } }));

export const translatedEndingSlugs = (
  locale: TranslatedLocale
): Promise<readonly TranslatedEndingSlug[]> =>
  unwrap(() =>
    apiServer.GET('/translations/{locale}/words/slugs', { params: { path: { locale } } })
  );

export const translatedEnding = (
  locale: TranslatedLocale,
  slug: string
): Promise<TranslatedEndingDetail | null> =>
  getOrNull(() =>
    apiServer.GET('/translations/{locale}/words/{slug}', { params: { path: { locale, slug } } })
  );

export const glossedWords = (
  locale: TranslatedLocale,
  slug: string,
  cursor: string | undefined
): Promise<GlossedWordsPage | null> =>
  getPageOrNull(
    () =>
      apiServer.GET('/translations/{locale}/words/{slug}/words', {
        params: { path: { locale, slug }, query: cursor === undefined ? {} : { cursor } },
      }),
    cursor
  );
