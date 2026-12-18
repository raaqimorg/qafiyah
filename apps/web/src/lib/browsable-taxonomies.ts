export const BROWSABLE_TAXONOMIES = ['eras', 'meters', 'rhymes', 'themes', 'collections'] as const;

export type BrowsableTaxonomy = (typeof BROWSABLE_TAXONOMIES)[number];

export function isBrowsableTaxonomy(value: string | undefined): value is BrowsableTaxonomy {
  return BROWSABLE_TAXONOMIES.some((taxonomy) => taxonomy === value);
}
