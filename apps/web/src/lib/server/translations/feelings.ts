import { apiServer } from '../client';
import { getPageOrNull, unwrap } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLocale } from '@/lib/i18n/locales';

export type TranslatedFeeling = Ok<'/translations/{locale}/feelings'>['data'][number];
export type TranslatedVersesPage = Ok<'/translations/{locale}/feelings/{slug}/verses'>;

export const translatedFeelings = (
  locale: TranslatedLocale
): Promise<readonly TranslatedFeeling[]> =>
  unwrap(() => apiServer.GET('/translations/{locale}/feelings', { params: { path: { locale } } }));

export const translatedFeelingVerses = (
  locale: TranslatedLocale,
  slug: string,
  cursor: string | undefined
): Promise<TranslatedVersesPage | null> =>
  getPageOrNull(
    () =>
      apiServer.GET('/translations/{locale}/feelings/{slug}/verses', {
        params: { path: { locale, slug }, query: cursor === undefined ? {} : { cursor } },
      }),
    cursor
  );
