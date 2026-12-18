import {
  createLoader,
  createSerializer,
  type inferParserType,
  parseAsInteger,
  parseAsNativeArrayOf,
  parseAsString,
} from 'nuqs';

const parseAsSlugs = parseAsNativeArrayOf(parseAsString);

export const poetSearchParsers = {
  meter: parseAsSlugs,
  rhyme: parseAsSlugs,
  theme: parseAsSlugs,
  cursor: parseAsString,
  page: parseAsInteger,
};

export type PoetSearchValues = inferParserType<typeof poetSearchParsers>;

export const loadPoetSearchParams = createLoader(poetSearchParsers);

export const serializePoetSearch = createSerializer(poetSearchParsers);

export function canonicalPoetSearch(search: URLSearchParams): URLSearchParams {
  const values = loadPoetSearchParams(search);
  const page =
    values.cursor === null || values.page === null || values.page < 2 ? null : values.page;
  return new URLSearchParams(serializePoetSearch({ ...values, page }));
}
