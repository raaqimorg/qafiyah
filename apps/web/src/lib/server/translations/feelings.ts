import { apiServer } from '../client';
import { getInLanguageOrNull, getPageInLanguageOrNull } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLabel } from './poems';
import type { TranslatedLocale } from '@/lib/i18n/locales';

type FeelingRow = Ok<'/feelings'>['data'][number];
type VersesPage = Ok<'/feelings/{slug}/verses'>;

export type TranslatedFeeling = {
  readonly slug: string;
  readonly name: string;
  readonly description?: string | undefined;
  readonly parentSlug?: string | undefined;
  readonly verseCount: number;
  readonly original: { readonly name: string };
};

export type TranslatedVerse = {
  readonly parts: readonly string[];
  readonly position: number;
  readonly poem: { readonly slug: string; readonly title: string };
  readonly poet: TranslatedLabel;
};

export type TranslatedVersesPage = Omit<VersesPage, 'data'> & {
  readonly data: readonly TranslatedVerse[];
};

function toFeeling(row: FeelingRow): TranslatedFeeling | null {
  if (row.translation === undefined || row.translation === null) return null;
  return {
    slug: row.slug,
    name: row.name,
    description: row.translation.description ?? undefined,
    parentSlug: row.parentSlug ?? undefined,
    verseCount: row.verseCount,
    original: { name: row.translation.original.name },
  };
}

export async function translatedFeelings(
  locale: TranslatedLocale
): Promise<readonly TranslatedFeeling[]> {
  const rows = await getInLanguageOrNull(locale, () =>
    apiServer.GET('/feelings', { params: { query: { locale } } })
  );
  return (rows ?? []).flatMap((row) => toFeeling(row) ?? []);
}

export async function translatedFeelingVerses(
  locale: TranslatedLocale,
  slug: string,
  cursor: string | undefined
): Promise<TranslatedVersesPage | null> {
  const page = await getPageInLanguageOrNull(
    locale,
    () =>
      apiServer.GET('/feelings/{slug}/verses', {
        params: {
          path: { slug },
          query: cursor === undefined ? { locale } : { cursor, locale },
        },
      }),
    cursor
  );
  return page === null
    ? null
    : {
        ...page,
        data: page.data.map((verse) => ({
          parts: verse.parts,
          position: verse.position,
          poem: { slug: verse.poem.slug, title: verse.poem.title },
          poet: { slug: verse.poet.slug, name: verse.poet.name },
        })),
      };
}
