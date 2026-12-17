import { listCollections, findCollection } from '@/lib/server/collections';
import {
  listMeters,
  listRhymes,
  listThemes,
  findMeter,
  findRhyme,
  findTheme,
} from '@/lib/server/taxonomies';

import type { CollectionSlug, MeterSlug, RhymeSlug, ThemeSlug } from '@/lib/api/brands';
import type { PoemSummary, TermStats } from '@/lib/api/schema-types';
import type { BrowsableTaxonomy } from '@/lib/browsable-taxonomies';
import type { CountNoun } from '@/lib/i18n/messages/types';
import type { PoemFilters } from '@/lib/server/poems';
import type { Locale } from '@qafiyah/config';

export type TermPageConfig = {
  readonly findTerm: (slug: string, locale: Locale) => Promise<TermStats | null>;
  readonly makeFilters: (slug: string) => PoemFilters;
  readonly secondary: (poem: PoemSummary) => string;
};

// oxlint-disable typescript/no-unsafe-type-assertion -- the route validates each slug before the lookup builds its brand
export const TERM_PAGE_CONFIG: Record<BrowsableTaxonomy, TermPageConfig> = {
  meters: {
    findTerm: (slug, locale) => findMeter(slug as MeterSlug, locale),
    makeFilters: (slug) => ({ meter: [slug as MeterSlug] }),
    secondary: (poem) => poem.poet.name,
  },
  rhymes: {
    findTerm: (slug, locale) => findRhyme(slug as RhymeSlug, locale),
    makeFilters: (slug) => ({ rhyme: [slug as RhymeSlug] }),
    secondary: (poem) => poem.meter.name,
  },
  themes: {
    findTerm: (slug, locale) => findTheme(slug as ThemeSlug, locale),
    makeFilters: (slug) => ({ theme: [slug as ThemeSlug] }),
    secondary: (poem) => poem.poet.name,
  },
  collections: {
    findTerm: (slug, locale) => findCollection(slug as CollectionSlug, locale),
    makeFilters: (slug) => ({ collection: [slug as CollectionSlug] }),
    secondary: (poem) => poem.poet.name,
  },
};

export type IndexPageConfig = {
  readonly listTerms: (locale: Locale) => Promise<readonly TermStats[]>;
  readonly filter?: (term: TermStats) => boolean;
  readonly countNoun: CountNoun;
};

export const INDEX_PAGE_CONFIG: Record<BrowsableTaxonomy, IndexPageConfig> = {
  meters: { listTerms: listMeters, countNoun: 'meters' },
  rhymes: { listTerms: listRhymes, filter: (term) => term.poemCount > 0, countNoun: 'letters' },
  themes: { listTerms: listThemes, countNoun: 'themes' },
  collections: { listTerms: listCollections, countNoun: 'collections' },
};
