import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { cursorParam, fetchCursorPage, unwrap } from './call-api';
import { apiServer } from './client';

import type { Feeling, FeelingVersePage } from '@/lib/api/schema-types';

export const listFeelings = (locale: Locale = DEFAULT_LOCALE): Promise<readonly Feeling[]> =>
  unwrap(() => apiServer.GET('/feelings', { params: { query: localeParam(locale) } }));

export function listFeelingVerses(
  slug: string,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<FeelingVersePage | null> {
  return fetchCursorPage(cursor, () =>
    apiServer.GET('/feelings/{slug}/verses', {
      params: {
        path: { slug },
        query: { ...localeParam(locale), ...cursorParam(cursor) },
      },
    })
  );
}
