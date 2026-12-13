import { localeQuery } from '@/lib/i18n/page';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { isNotFoundStatus } from './api-error';
import { apiServer } from './client';
import { apiFailure, safeCall, unwrap } from './unwrap';

import type { Ok } from './types';

export type FeelingRow = Ok<'/feelings'>['data'][number];
export type VersesPage = Ok<'/feelings/{slug}/verses'>;
export type FeelingVerseRow = VersesPage['data'][number];

export const allFeelings = (locale: Locale = DEFAULT_LOCALE): Promise<readonly FeelingRow[]> =>
  unwrap(() => apiServer.GET('/feelings', { params: { query: localeQuery(locale) } }));

export async function feelingVerses(
  slug: string,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<VersesPage | null> {
  const result = await safeCall(() =>
    apiServer.GET('/feelings/{slug}/verses', {
      params: {
        path: { slug },
        query: { ...localeQuery(locale), ...(cursor === undefined ? {} : { cursor }) },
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
