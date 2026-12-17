import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { isNotFoundStatus } from './api-error';
import { apiServer } from './client';
import { apiFailure, safeCall, unwrap } from './unwrap';

import type { Ok } from './types';

export type Feeling = Ok<'/feelings'>['data'][number];
export type FeelingVersesPage = Ok<'/feelings/{slug}/verses'>;
export type FeelingVerse = FeelingVersesPage['data'][number];

export const allFeelings = (locale: Locale = DEFAULT_LOCALE): Promise<readonly Feeling[]> =>
  unwrap(() => apiServer.GET('/feelings', { params: { query: localeParam(locale) } }));

export async function feelingVerses(
  slug: string,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<FeelingVersesPage | null> {
  const result = await safeCall(() =>
    apiServer.GET('/feelings/{slug}/verses', {
      params: {
        path: { slug },
        query: { ...localeParam(locale), ...(cursor === undefined ? {} : { cursor }) },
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
