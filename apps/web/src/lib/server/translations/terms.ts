import { apiServer } from '../client';
import { getInLanguageOrNull } from '../unwrap';

import type { TranslatedLocale } from '@/lib/i18n/locales';

export type TermKind = 'eras' | 'meters' | 'rhymes' | 'themes' | 'collections' | 'poem-types';

export type TranslatedTerm = {
  readonly slug: string;
  readonly name: string;
  readonly description?: string | undefined;
  readonly poemsCount: number;
  readonly original: { readonly name: string };
};

type TermRow = {
  readonly slug: string;
  readonly name: string;
  readonly poemsCount: number;
  readonly translation?: {
    readonly description?: string | null;
    readonly original: { readonly name: string };
  } | null;
};

type Answer<T> = Promise<{
  readonly data?: { readonly data: T } | undefined;
  readonly error?: unknown;
  readonly response: Response;
}>;

function toTerm(row: TermRow): TranslatedTerm | null {
  if (row.translation === undefined || row.translation === null) return null;
  return {
    slug: row.slug,
    name: row.name,
    description: row.translation.description ?? undefined,
    poemsCount: row.poemsCount,
    original: { name: row.translation.original.name },
  };
}

function list(kind: TermKind, locale: TranslatedLocale): Answer<readonly TermRow[]> {
  const params = { params: { query: { locale } } };
  switch (kind) {
    case 'eras':
      return apiServer.GET('/eras', params);
    case 'meters':
      return apiServer.GET('/meters', params);
    case 'rhymes':
      return apiServer.GET('/rhymes', params);
    case 'themes':
      return apiServer.GET('/themes', params);
    case 'collections':
      return apiServer.GET('/collections', params);
    case 'poem-types':
      return apiServer.GET('/poem-types', params);
  }
}

function one(kind: TermKind, locale: TranslatedLocale, slug: string): Answer<TermRow> {
  const params = { params: { path: { slug }, query: { locale } } };
  switch (kind) {
    case 'eras':
      return apiServer.GET('/eras/{slug}', params);
    case 'meters':
      return apiServer.GET('/meters/{slug}', params);
    case 'rhymes':
      return apiServer.GET('/rhymes/{slug}', params);
    case 'themes':
      return apiServer.GET('/themes/{slug}', params);
    case 'collections':
      return apiServer.GET('/collections/{slug}', params);
    case 'poem-types':
      return apiServer.GET('/poem-types/{slug}', params);
  }
}

export async function translatedTerms(
  locale: TranslatedLocale,
  kind: TermKind
): Promise<readonly TranslatedTerm[]> {
  const rows = await getInLanguageOrNull(locale, () => list(kind, locale));
  return (rows ?? []).flatMap((row) => toTerm(row) ?? []);
}

export async function translatedTerm(
  locale: TranslatedLocale,
  kind: TermKind,
  slug: string
): Promise<TranslatedTerm | null> {
  const row = await getInLanguageOrNull(locale, () => one(kind, locale, slug));
  return row === null ? null : toTerm(row);
}
