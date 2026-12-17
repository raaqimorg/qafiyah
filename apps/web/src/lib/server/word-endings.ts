import { localeParam } from '@/lib/i18n/locales';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import { apiFailure, findInLocale, isNotFoundStatus, callApi, unwrap } from './call-api';
import { apiServer } from './client';

import type { WordEndingSlug } from '@/lib/api/brands';
import type { WordEnding, WordEndingSummary, WordEndingWordPage } from '@/lib/api/schema-types';

export const listWordEndings = (
  locale: Locale = DEFAULT_LOCALE
): Promise<readonly WordEndingSummary[]> =>
  unwrap(() => apiServer.GET('/word-endings', { params: { query: localeParam(locale) } }));

export async function listWordEndingSlugs(): Promise<readonly string[]> {
  const rows = await unwrap(() => apiServer.GET('/word-endings/slugs'));
  return rows.map((row) => row.slug);
}

export const findWordEnding = (
  slug: WordEndingSlug,
  locale: Locale = DEFAULT_LOCALE
): Promise<WordEnding | null> =>
  findInLocale(locale, () =>
    apiServer.GET('/word-endings/{slug}', {
      params: { path: { slug }, query: localeParam(locale) },
    })
  );

export async function listWordEndingWords(
  slug: WordEndingSlug,
  cursor: string | undefined,
  locale: Locale = DEFAULT_LOCALE
): Promise<WordEndingWordPage | null> {
  const result = await callApi(() =>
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
