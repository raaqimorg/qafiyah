const SEARCH_PARAM_KEYS = [
  'q',
  'exact',
  'era_slugs',
  'meter_slugs',
  'rhyme_slugs',
  'theme_slugs',
  'poem_type_slugs',
  'collection_slugs',
  'poet_slugs',
] as const;

export function serverSearchOf(url: URL): string {
  const kept = new URLSearchParams();
  for (const key of SEARCH_PARAM_KEYS) {
    for (const value of url.searchParams.getAll(key)) kept.append(key, value);
  }
  const search = kept.toString();
  return search === '' ? '' : `?${search}`;
}
