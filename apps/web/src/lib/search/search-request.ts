import { localeParam } from '@/lib/i18n/locales';

import type { Locale, SearchSection } from '@qafiyah/config';

export type SearchInput = {
  readonly query: string;
  readonly section: SearchSection;
  readonly cursor?: string | undefined;
  readonly eras: readonly string[];
  readonly meters: readonly string[];
  readonly rhymes: readonly string[];
  readonly themes: readonly string[];
  readonly poemTypes: readonly string[];
  readonly collections: readonly string[];
  readonly poets: readonly string[];
  readonly exact: boolean;
  readonly locale: Locale;
};

export type SearchRequestParams = {
  readonly query: string;
  readonly sections: SearchSection[];
  readonly poemsCursor?: string;
  readonly poetsCursor?: string;
  readonly era: string[];
  readonly meter: string[];
  readonly rhyme: string[];
  readonly theme: string[];
  readonly poemType: string[];
  readonly collection: string[];
  readonly poet: string[];
  readonly exact: boolean;
  readonly locale?: Locale;
};

export function searchRequestParams(input: SearchInput): SearchRequestParams {
  const poems = input.section === 'poems';
  const { cursor } = input;
  return {
    query: input.query,
    sections: [input.section],
    ...(poems && cursor !== undefined ? { poemsCursor: cursor } : {}),
    ...(!poems && cursor !== undefined ? { poetsCursor: cursor } : {}),
    era: [...input.eras],
    meter: poems ? [...input.meters] : [],
    rhyme: poems ? [...input.rhymes] : [],
    theme: poems ? [...input.themes] : [],
    poemType: poems ? [...input.poemTypes] : [],
    collection: poems ? [...input.collections] : [],
    poet: poems ? [...input.poets] : [],
    exact: input.exact,
    ...localeParam(input.locale),
  };
}

export function searchQueryKey(input: SearchInput): readonly unknown[] {
  const { cursor: _cursor, ...rest } = input;
  return ['search', input.section, rest];
}
