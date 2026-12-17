import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { layoutColumns } from './column-layout';
import { buildFeelingTree } from './feeling-tree';

const SEED = readFileSync(
  fileURLToPath(new URL('../../../../../scripts/db/sql/feelings.sql', import.meta.url)),
  'utf8'
);
const SEED_ROWS = [...SEED.matchAll(/\((\d+), (NULL|\d+), '([^']+)', '([^']+)', '[^']*', \d+\)/gu)];
const SLUG_BY_ID = new Map(SEED_ROWS.map((m) => [m[1], m[3] ?? '']));
const SEED_TREE = buildFeelingTree(
  SEED_ROWS.map((m) => ({
    slug: m[3] ?? '',
    name: m[4] ?? '',
    verseCount: 1,
    ...(m[2] === 'NULL' ? {} : { parentSlug: SLUG_BY_ID.get(m[2] ?? '') ?? '' }),
  }))
);

const PATHS: readonly (readonly number[])[] = [
  [],
  ...SEED_TREE.flatMap((core, i) => [
    [i],
    ...core.children.flatMap((sub, j) => [[i, j], ...sub.children.map((_, k) => [i, j, k])]),
  ]),
];

const SMALL = buildFeelingTree([
  { slug: 'a', name: 'A', verseCount: 1 },
  { slug: 'b', name: 'B', verseCount: 1 },
  { slug: 'c', name: 'C', verseCount: 1 },
  { slug: 'c1', name: 'C1', verseCount: 1, parentSlug: 'c' },
  { slug: 'c2', name: 'C2', verseCount: 1, parentSlug: 'c' },
  { slug: 'c2x', name: 'C2X', verseCount: 1, parentSlug: 'c2' },
]);

describe('layoutColumns', () => {
  it('puts the core feelings in the first column, one row each, in order', () => {
    const layout = layoutColumns(SMALL, []);
    expect(layout.feelings.map((item) => [item.slug, item.column, item.row])).toEqual([
      ['a', 0, 0],
      ['b', 0, 1],
      ['c', 0, 2],
    ]);
    expect(layout.rows).toBe(3);
  });

  it('opens the chosen feeling into the next column, centred on its row', () => {
    const layout = layoutColumns(SMALL, [2]);
    const subs = layout.feelings.filter((item) => item.column === 1);
    expect(subs.map((item) => [item.slug, item.row])).toEqual([
      ['c1', 1.5],
      ['c2', 2.5],
    ]);
    expect(layout.rows).toBe(3.5);
  });

  it('opens the chosen sub-feeling into the third column', () => {
    const layout = layoutColumns(SMALL, [2, 1]);
    expect(layout.feelings.filter((item) => item.column === 2).map((item) => item.slug)).toEqual([
      'c2x',
    ]);
  });

  it('links each opened feeling to its parent, and each core feeling to the trunk', () => {
    const layout = layoutColumns(SMALL, [2, 1]);
    const parentOf = Object.fromEntries(
      layout.feelings.map((item) => [item.slug, item.parent?.row ?? null])
    );
    expect(parentOf).toEqual({ a: null, b: null, c: null, c1: 2, c2: 2, c2x: 2.5 });
  });

  it('never starts a column above the first row', () => {
    const above = PATHS.filter((path) =>
      layoutColumns(SEED_TREE, path).feelings.some((item) => item.row < 0)
    ).map((path) => path.join('-'));
    expect(above).toEqual([]);
  });

  it('keeps every label of every seed page in its own row', () => {
    const shared = PATHS.filter((path) => {
      const slots = layoutColumns(SEED_TREE, path).feelings.map(
        (item) => `${item.column}:${item.row}`
      );
      return new Set(slots).size !== slots.length;
    }).map((path) => path.join('-'));
    expect(shared).toEqual([]);
  });

  it('fits every seed page in 12 rows or fewer, so a phone tree stays under 600 px', () => {
    const tallest = Math.max(...PATHS.map((path) => layoutColumns(SEED_TREE, path).rows));
    expect(tallest).toBeLessThanOrEqual(12);
  });

  it('places the same feelings as the wide tree, keyed by their path', () => {
    const layout = layoutColumns(SEED_TREE, [1, 0]);
    expect(layout.feelings.every((item) => item.key === item.path.join('-'))).toBe(true);
  });
});
