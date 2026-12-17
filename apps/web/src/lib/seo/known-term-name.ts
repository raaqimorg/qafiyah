export const UNKNOWN_SLUG = 'ghayrmaruf';

export function knownTermName(
  term: { readonly slug: string; readonly name: string } | null | undefined
): string | undefined {
  return term && term.slug !== UNKNOWN_SLUG ? term.name : undefined;
}
