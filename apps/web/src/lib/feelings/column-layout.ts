import type { FeelingNode } from '@/lib/feelings/feeling-tree';

export type Column = 0 | 1 | 2;

type ColumnSlot = { readonly column: Column; readonly row: number };

type ColumnFeeling = ColumnSlot & {
  readonly key: string;
  readonly path: readonly number[];
  readonly slug: string;
  readonly name: string;
  readonly parent: ColumnSlot | null;
};

export type ColumnLayout = {
  readonly feelings: readonly ColumnFeeling[];
  readonly rows: number;
};

export function layoutColumns(tree: readonly FeelingNode[], path: readonly number[]): ColumnLayout {
  const placedFeelings: ColumnFeeling[] = [];
  const place = (
    feelings: readonly FeelingNode[],
    prefix: readonly number[],
    column: Column,
    parent: ColumnSlot | null
  ): void => {
    const first = parent === null ? 0 : Math.max(0, parent.row - (feelings.length - 1) / 2);
    feelings.forEach((feeling, index) => {
      const at = [...prefix, index];
      placedFeelings.push({
        key: at.join('-'),
        path: at,
        slug: feeling.slug,
        name: feeling.name,
        column,
        row: first + index,
        parent,
      });
    });
  };

  place(tree, [], 0, null);
  const [core, sub] = path;
  const chosenCore = core === undefined ? undefined : tree[core];
  if (core !== undefined && chosenCore !== undefined) {
    place(chosenCore.children, [core], 1, { column: 0, row: core });
    const chosenSub = sub === undefined ? undefined : chosenCore.children[sub];
    const subItem = placedFeelings.find((item) => item.column === 1 && item.path[1] === sub);
    if (chosenSub !== undefined && subItem !== undefined) {
      place(chosenSub.children, subItem.path, 2, { column: 1, row: subItem.row });
    }
  }

  return {
    feelings: placedFeelings,
    rows: Math.max(0, ...placedFeelings.map((item) => item.row + 1)),
  };
}
