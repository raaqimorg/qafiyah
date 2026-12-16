import type { components } from '@/lib/generated/openapi/schema.gen';

type Feeling = components['schemas']['Feeling'];

export type FeelingNode = {
  readonly slug: string;
  readonly name: string;
  readonly verseCount: number;
  readonly children: readonly FeelingNode[];
};

export function buildFeelingTree(
  feelings: readonly Pick<Feeling, 'slug' | 'name' | 'verseCount' | 'parentSlug'>[]
): readonly FeelingNode[] {
  const childrenOf = (parent: string | null): readonly FeelingNode[] =>
    feelings
      .filter((feeling) => (feeling.parentSlug ?? null) === parent)
      .map((feeling) => ({
        slug: feeling.slug,
        name: feeling.name,
        verseCount: feeling.verseCount,
        children: childrenOf(feeling.slug),
      }));
  return childrenOf(null);
}

export function findFeelingPath(
  tree: readonly FeelingNode[],
  slug: string
): readonly number[] | null {
  for (const [index, feeling] of tree.entries()) {
    if (feeling.slug === slug) return [index];
    const below = findFeelingPath(feeling.children, slug);
    if (below) return [index, ...below];
  }
  return null;
}
