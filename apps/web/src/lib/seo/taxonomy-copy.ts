import { allCollections, getCollection } from '@/lib/server/collections';
import {
  allMeters,
  allRhymes,
  allThemes,
  getMeter,
  getRhyme,
  getTheme,
} from '@/lib/server/taxonomies';

import type { CollectionSlug, MeterSlug, RhymeSlug, ThemeSlug } from '@/lib/api/brands';
import type { CountKind } from '@/lib/i18n/messages/types';
import type { PoemFilters } from '@/lib/server/poems';
import type { Ok } from '@/lib/server/types';
import type { TaxonomySection } from '@/lib/urls';
import type { Locale } from '@qafiyah/config';

type PoemRow = Ok<'/poems'>['data'][number];

export type TermData = {
  readonly name: string;
  readonly slug: string;
  readonly poemsCount: number;
};
export type IndexTermData = TermData & { readonly poetsCount?: number };

export type TermPageConfig = {
  readonly get: (slug: string, locale: Locale) => Promise<TermData | null>;
  readonly makeFilters: (slug: string) => PoemFilters;
  readonly secondary: (poem: PoemRow) => string;
};

// oxlint-disable typescript/no-unsafe-type-assertion -- the route validates each slug before the lookup builds its brand
export const TERM_PAGE_CONFIG: Record<TaxonomySection, TermPageConfig> = {
  meters: {
    get: (slug, locale) => getMeter(slug as MeterSlug, locale),
    makeFilters: (slug) => ({ meterSlugs: [slug as MeterSlug] }),
    secondary: (poem) => poem.poet.name,
  },
  rhymes: {
    get: (slug, locale) => getRhyme(slug as RhymeSlug, locale),
    makeFilters: (slug) => ({ rhymeSlugs: [slug as RhymeSlug] }),
    secondary: (poem) => poem.meter.name,
  },
  themes: {
    get: (slug, locale) => getTheme(slug as ThemeSlug, locale),
    makeFilters: (slug) => ({ themeSlugs: [slug as ThemeSlug] }),
    secondary: (poem) => poem.poet.name,
  },
  collections: {
    get: (slug, locale) => getCollection(slug as CollectionSlug, locale),
    makeFilters: (slug) => ({ collectionSlugs: [slug as CollectionSlug] }),
    secondary: (poem) => poem.poet.name,
  },
};

export type IndexPageConfig = {
  readonly all: (locale: Locale) => Promise<readonly IndexTermData[]>;
  readonly filter?: (term: IndexTermData) => boolean;
  readonly countKind: CountKind;
};

export const INDEX_PAGE_CONFIG: Record<TaxonomySection, IndexPageConfig> = {
  meters: { all: allMeters, countKind: 'meters' },
  rhymes: { all: allRhymes, filter: (term) => term.poemsCount > 0, countKind: 'letters' },
  themes: { all: allThemes, countKind: 'themes' },
  collections: { all: allCollections, countKind: 'collections' },
};
