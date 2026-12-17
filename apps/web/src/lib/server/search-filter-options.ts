import { ResultAsync } from 'neverthrow';

import {
  type SearchFilterOptions,
  sortMeterOptions,
  toSelectOptions,
} from '@/lib/search/filter-options';
import { listCollections } from '@/lib/server/collections';
import {
  listEras,
  listMeters,
  listPoemTypes,
  listRhymes,
  listThemes,
} from '@/lib/server/taxonomies';

import type { Locale } from '@qafiyah/config';

export const NO_SEARCH_FILTER_OPTIONS: SearchFilterOptions = {
  eras: [],
  meters: [],
  rhymes: [],
  themes: [],
  poemTypes: [],
  collections: [],
};

export function getSearchFilterOptions(locale: Locale): ResultAsync<SearchFilterOptions, unknown> {
  return ResultAsync.fromPromise(
    Promise.all([
      listEras(locale),
      listMeters(locale),
      listRhymes(locale),
      listThemes(locale),
      listPoemTypes(locale),
      listCollections(locale),
    ]),
    (error) => error
  ).map(([eras, meters, rhymes, themes, poemTypes, collections]) => ({
    eras: toSelectOptions(eras),
    meters: sortMeterOptions(toSelectOptions(meters)),
    rhymes: toSelectOptions(rhymes),
    themes: toSelectOptions(themes),
    poemTypes: toSelectOptions(poemTypes),
    collections: toSelectOptions(collections),
  }));
}
