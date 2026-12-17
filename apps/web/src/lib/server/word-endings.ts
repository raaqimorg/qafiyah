import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { isNotFoundStatus } from './api-error';
import { apiServer } from './client';
import { apiFailure, getInLanguageOrNull, safeCall, unwrap } from './unwrap';

import type { Ok } from './types';

export type WordEndingSummary = Ok<'/word-endings'>['data'][number];
export type WordEnding = Ok<'/word-endings/{slug}'>['data'];
export type WordEndingWordsPage = Ok<'/word-endings/{slug}/words'>;

export const oneLetterEndings = (
  locale: Locale = DEFAULT_LOCALE
): Promise<readonly WordEndingSummary[]> =>
  unwrap(() => apiServer.GET('/word-endings', { params: { query: localeParam(locale) } }));

export async function wordEndingSlugs(): Promise<readonly string[]> {
  const rows = await unwrap(() => apiServer.GET('/word-endings/slugs'));
  return rows.map((row) => row.slug);
}

export const wordEnding = (
  slug: string,
  locale: Locale = DEFAULT_LOCALE
): Promise<WordEnding | null> =>
  getInLanguageOrNull(locale, () =>
    apiServer.GET('/word-endings/{slug}', {
      params: { path: { slug }, query: localeParam(locale) },
    })
  );

export async function wordEndingWords(
  slug: string,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<WordEndingWordsPage | null> {
  const result = await safeCall(() =>
    apiServer.GET('/word-endings/{slug}/words', {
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
