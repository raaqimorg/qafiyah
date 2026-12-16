import { SITE_NAME_AR } from '@/lib/constants/site-meta';

const META_DESCRIPTION_OPTIMAL_LENGTH = 300;

export function sanitizeMetaText(value: string): string {
  return value
    .replaceAll(/["\\]|(?<![A-Za-z])'/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

export function truncateMetaText(value: string): string {
  return value.length > META_DESCRIPTION_OPTIMAL_LENGTH
    ? value.slice(0, META_DESCRIPTION_OPTIMAL_LENGTH)
    : value;
}

export function excerptAtWordBoundary(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const cut = value.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
}

export const UNKNOWN_TERM_SLUG = 'ghayrmaruf';

export function knownTermName(
  term: { readonly slug: string; readonly name: string } | null | undefined
): string | undefined {
  return term && term.slug !== UNKNOWN_TERM_SLUG ? term.name : undefined;
}

export function withBrand(lead: string, siteName: string = SITE_NAME_AR): string {
  return `${lead} | ${siteName}`;
}
