import { apiServer } from '../client';
import { getInLanguageOrNull, getPageInLanguageOrNull } from '../unwrap';

import type { Ok } from '../types';
import type { TranslatedLabel } from './poems';
import type { TranslatedLocale } from '@/lib/i18n/locales';

type PoetsPage = Ok<'/poets'>;

export type TranslatedPoet = {
  readonly slug: string;
  readonly name: string;
  readonly nickname?: string | undefined;
  readonly bio?: string | undefined;
  readonly era: TranslatedLabel;
  readonly poemsCount: number;
  readonly original: { readonly name: string };
};

export type TranslatedPoetsPage = Omit<PoetsPage, 'data'> & {
  readonly data: readonly { readonly slug: string; readonly name: string }[];
};

export async function translatedPoet(
  locale: TranslatedLocale,
  slug: string
): Promise<TranslatedPoet | null> {
  const poet = await getInLanguageOrNull(locale, () =>
    apiServer.GET('/poets/{slug}', { params: { path: { slug }, query: { locale } } })
  );
  if (poet?.translation === undefined || poet.translation === null) return null;
  return {
    slug: poet.slug,
    name: poet.name,
    nickname: poet.nickname ?? undefined,
    bio: poet.bio ?? undefined,
    era: { slug: poet.era.slug, name: poet.era.name },
    poemsCount: poet.poemsCount,
    original: { name: poet.translation.original.name },
  };
}

export async function translatedPoets(
  locale: TranslatedLocale,
  era: string | undefined,
  cursor: string | undefined
): Promise<TranslatedPoetsPage | null> {
  const page = await getPageInLanguageOrNull(
    locale,
    () =>
      apiServer.GET('/poets', {
        params: {
          query: {
            locale,
            ...(era === undefined ? {} : { era }),
            ...(cursor === undefined ? {} : { cursor }),
          },
        },
      }),
    cursor
  );
  return page === null
    ? null
    : { ...page, data: page.data.map((poet) => ({ slug: poet.slug, name: poet.name })) };
}
