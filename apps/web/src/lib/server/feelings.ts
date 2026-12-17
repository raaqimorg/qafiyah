import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { apiFailure, isNotFoundStatus, safeCall, unwrap } from './call-api';
import { apiServer } from './client';

import type { Feeling, FeelingVersePage } from '@/lib/api/schema-types';

export const allFeelings = (locale: Locale = DEFAULT_LOCALE): Promise<readonly Feeling[]> =>
  unwrap(() => apiServer.GET('/feelings', { params: { query: localeParam(locale) } }));

export async function feelingVerses(
  slug: string,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<FeelingVersePage | null> {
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
