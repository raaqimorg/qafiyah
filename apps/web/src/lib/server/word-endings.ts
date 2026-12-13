import { localeQuery } from '@/lib/i18n/page';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { isNotFoundStatus } from './api-error';
import { apiServer } from './client';
import { apiFailure, safeCall, unwrap } from './unwrap';

import type { Ok } from './types';

export type WordEndingRow = Ok<'/words'>['data'][number];
export type WordEnding = Ok<'/words/{slug}'>['data'];
export type WordEndingWordsPage = Ok<'/words/{slug}/words'>;

export const oneLetterEndings = (
  locale: Locale = DEFAULT_LOCALE
): Promise<readonly WordEndingRow[]> =>
  unwrap(() => apiServer.GET('/words', { params: { query: localeQuery(locale) } }));

export async function wordEndingSlugs(): Promise<readonly string[]> {
  const rows = await unwrap(() => apiServer.GET('/words/slugs'));
  return rows.map((row) => row.slug);
}

export async function wordEnding(
  slug: string,
  locale: Locale = DEFAULT_LOCALE
): Promise<WordEnding | null> {
  const result = await safeCall(() =>
    apiServer.GET('/words/{slug}', { params: { path: { slug }, query: localeQuery(locale) } })
  );
  if (result.data === undefined) {
    if (isNotFoundStatus(result.status)) return null;
    throw apiFailure(result);
  }
  return result.data.data;
}

export async function wordEndingWords(
  slug: string,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<WordEndingWordsPage | null> {
  const result = await safeCall(() =>
    apiServer.GET('/words/{slug}/words', {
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
