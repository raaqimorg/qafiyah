import { apiServer } from '../client';
import { getOrNull, getPageOrNull } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLocale } from '@/lib/i18n/locales';

export type TranslatedPoem = Ok<'/translations/{locale}/poems/{slug}'>['data'];
export type TranslatedPoemsPage = Ok<'/translations/{locale}/poems'>;
export type TranslatedPoemSlugsPage = Ok<'/translations/{locale}/poems/slugs'>;

export type TranslatedPoemsQuery = {
  readonly cursor?: string | undefined;
  readonly poet?: string | undefined;
  readonly meter?: string | undefined;
  readonly rhyme?: string | undefined;
  readonly theme?: string | undefined;
  readonly collection?: string | undefined;
};

function present(query: TranslatedPoemsQuery): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(query).filter((entry): entry is [string, string] => entry[1] !== undefined)
  );
}

export const translatedPoem = (
  locale: TranslatedLocale,
  slug: string
): Promise<TranslatedPoem | null> =>
  getOrNull(() =>
    apiServer.GET('/translations/{locale}/poems/{slug}', { params: { path: { locale, slug } } })
  );

export const translatedPoems = (
  locale: TranslatedLocale,
  query: TranslatedPoemsQuery
): Promise<TranslatedPoemsPage | null> =>
  getPageOrNull(
    () =>
      apiServer.GET('/translations/{locale}/poems', {
        params: { path: { locale }, query: present(query) },
      }),
    query.cursor
  );

export const translatedPoemSlugs = (
  locale: TranslatedLocale,
  cursor: string | undefined
): Promise<TranslatedPoemSlugsPage | null> =>
  getPageOrNull(
    () =>
      apiServer.GET('/translations/{locale}/poems/slugs', {
        params: { path: { locale }, query: cursor === undefined ? {} : { cursor } },
      }),
    cursor
  );
