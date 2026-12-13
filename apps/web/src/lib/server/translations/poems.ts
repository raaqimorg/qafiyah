import { apiServer } from '../client';
import { getInLanguageOrNull, getPageInLanguageOrNull } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLocale } from '@/lib/i18n/locales';

export type TranslatedLabel = { readonly slug: string; readonly name: string };

type PoemDetail = Ok<'/poems/{slug}'>['data'];
type PoemsPage = Ok<'/poems'>;
type PoemListItem = PoemsPage['data'][number];

export type TranslatedPoem = {
  readonly slug: string;
  readonly title: string;
  readonly verses: readonly (readonly string[])[];
  readonly verseCount: number;
  readonly translator?: string | undefined;
  readonly source?: string | undefined;
  readonly poet: TranslatedLabel;
  readonly era: TranslatedLabel;
  readonly meter: TranslatedLabel;
  readonly theme: TranslatedLabel;
  readonly rhyme: TranslatedLabel;
  readonly poemType: TranslatedLabel;
  readonly original: { readonly title: string; readonly poetName: string };
};

export type TranslatedPoemListItem = {
  readonly slug: string;
  readonly title: string;
  readonly poet: TranslatedLabel;
};

export type TranslatedPoemsPage = Omit<PoemsPage, 'data'> & {
  readonly data: readonly TranslatedPoemListItem[];
};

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

const label = (ref: { readonly slug: string; readonly name: string }): TranslatedLabel => ({
  slug: ref.slug,
  name: ref.name,
});

function toPoem(poem: PoemDetail): TranslatedPoem | null {
  if (poem.translation === undefined || poem.translation === null) return null;
  return {
    slug: poem.slug,
    title: poem.title,
    verses: poem.verses,
    verseCount: poem.verseCount,
    translator: poem.translation.translator ?? undefined,
    source: poem.translation.source ?? undefined,
    poet: label(poem.poet),
    era: label(poem.era),
    meter: label(poem.meter),
    theme: label(poem.theme),
    rhyme: label(poem.rhyme),
    poemType: label(poem.poemType),
    original: {
      title: poem.translation.original.title,
      poetName: poem.translation.original.poetName,
    },
  };
}

const toListItem = (poem: PoemListItem): TranslatedPoemListItem => ({
  slug: poem.slug,
  title: poem.title,
  poet: label(poem.poet),
});

export async function translatedPoem(
  locale: TranslatedLocale,
  slug: string
): Promise<TranslatedPoem | null> {
  const poem = await getInLanguageOrNull(locale, () =>
    apiServer.GET('/poems/{slug}', { params: { path: { slug }, query: { locale } } })
  );
  return poem === null ? null : toPoem(poem);
}

export async function translatedPoems(
  locale: TranslatedLocale,
  query: TranslatedPoemsQuery
): Promise<TranslatedPoemsPage | null> {
  const page = await getPageInLanguageOrNull(
    locale,
    () => apiServer.GET('/poems', { params: { query: { ...present(query), locale } } }),
    query.cursor
  );
  return page === null ? null : { ...page, data: page.data.map(toListItem) };
}

export const translatedPoemSlugs = (
  locale: TranslatedLocale,
  cursor: string | undefined
): Promise<Ok<'/poems/slugs'> | null> =>
  getPageInLanguageOrNull(
    locale,
    () =>
      apiServer.GET('/poems/slugs', {
        params: { query: cursor === undefined ? { locale } : { cursor, locale } },
      }),
    cursor
  );
