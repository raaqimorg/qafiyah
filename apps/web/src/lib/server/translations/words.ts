import { apiServer } from '../client';
import { getInLanguageOrNull, getPageInLanguageOrNull } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLocale } from '@/lib/i18n/locales';

type EndingRow = Ok<'/words'>['data'][number];

export type GlossedWordsPage = Ok<'/words/{slug}/words'>;

export type TranslatedEnding = {
  readonly ending: string;
  readonly slug: string;
  readonly label?: string | undefined;
  readonly description: string;
  readonly wordsCount: number;
};

export type TranslatedEndingDetail = TranslatedEnding & {
  readonly shorter: readonly TranslatedEnding[];
  readonly longer: readonly TranslatedEnding[];
};

function toEnding(row: EndingRow): TranslatedEnding | null {
  if (row.translation === undefined || row.translation === null) return null;
  return {
    ending: row.ending,
    slug: row.slug,
    label: row.translation.label ?? undefined,
    description: row.translation.description,
    wordsCount: row.wordsCount,
  };
}

const translated = (rows: readonly EndingRow[]): readonly TranslatedEnding[] =>
  rows.flatMap((row) => toEnding(row) ?? []);

export async function translatedEndings(
  locale: TranslatedLocale
): Promise<readonly TranslatedEnding[]> {
  const rows = await getInLanguageOrNull(locale, () =>
    apiServer.GET('/words', { params: { query: { locale } } })
  );
  return translated(rows ?? []);
}

export async function translatedEnding(
  locale: TranslatedLocale,
  slug: string
): Promise<TranslatedEndingDetail | null> {
  const detail = await getInLanguageOrNull(locale, () =>
    apiServer.GET('/words/{slug}', { params: { path: { slug }, query: { locale } } })
  );
  const ending = detail === null ? null : toEnding(detail);
  if (detail === null || ending === null) return null;
  return { ...ending, shorter: translated(detail.shorter), longer: translated(detail.longer) };
}

export const glossedWords = (
  locale: TranslatedLocale,
  slug: string,
  cursor: string | undefined
): Promise<GlossedWordsPage | null> =>
  getPageInLanguageOrNull(
    locale,
    () =>
      apiServer.GET('/words/{slug}/words', {
        params: {
          path: { slug },
          query: cursor === undefined ? { locale } : { cursor, locale },
        },
      }),
    cursor
  );
