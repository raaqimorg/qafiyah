import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { buildFeelingTree, type FeelingNode } from './feeling-tree';
import {
  FONT_SIZE_BY_DEPTH,
  FRAME_PAD,
  labelBox,
  layoutUpright,
  type PlacedFeeling,
  type Point,
  type UprightLayout,
} from './upright-layout';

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

const ENGLISH_NAMES: Readonly<Record<string, string>> = {
  alghadab: 'Anger',
  alkhidhlan: 'Letdown',
  aldhull: 'Humiliation',
  alhiqd: 'Bitterness',
  alsukht: 'Displeasure',
  albatsh: 'Aggression',
  alihbat: 'Frustration',
  aljafa: 'Estrangement',
  alintiqad: 'Criticism',
  alsurur: 'Happiness',
  almarah: 'Playfulness',
  alrida: 'Contentment',
  alihtimam: 'Interest',
  alfakhr: 'Pride',
  alqabul: 'Acceptance',
  alizza: 'Might',
  alsakina: 'Serenity',
  althiqa: 'Trust',
  altafaul: 'Optimism',
  alishmizaz: 'Disgust',
  alistinkar: 'Disapproval',
  alkhayba: 'Disappointment',
  alistiqbah: 'Repugnance',
  alnufur: 'Aversion',
};

const inEnglish = (tree: readonly FeelingNode[]): readonly FeelingNode[] =>
  tree.map((feeling) => ({
    ...feeling,
    name: ENGLISH_NAMES[feeling.slug] ?? feeling.name,
    children: inEnglish(feeling.children),
  }));

const ENGLISH_TREE = inEnglish(SEED_TREE);

const textBox = ({ name, depth, point }: PlacedFeeling) => {
  const size = FONT_SIZE_BY_DEPTH[depth];
  const half = (name.length * size * 0.55) / 2;
  return {
    left: point.x - half,
    right: point.x + half,
    top: point.y - size * 0.75,
    bottom: point.y + size * 0.75,
  };
};

const collisions = (layout: UprightLayout): readonly string[] =>
  layout.feelings.flatMap((a, i) =>
    layout.feelings.slice(i + 1).flatMap((b) => {
      const [p, q] = [textBox(a), textBox(b)];
      const overlap =
        Math.min(p.right, q.right) > Math.max(p.left, q.left) &&
        Math.min(p.bottom, q.bottom) > Math.max(p.top, q.top);
      return overlap ? [`${a.name}|${b.name}`] : [];
    })
  );

const toView = ({ viewBox, scale, anchor }: UprightLayout, point: Point): Point => ({
  x: viewBox.x + viewBox.w / 2 + scale * (point.x - anchor.x),
  y: viewBox.y + FRAME_PAD + scale * (point.y - anchor.y),
});

const outside = (layout: UprightLayout): readonly string[] =>
  layout.feelings
    .filter((item) =>
      labelBox(item)
        .map((point) => toView(layout, point))
        .some(
          ({ x, y }) =>
            x < layout.viewBox.x ||
            x > layout.viewBox.x + layout.viewBox.w ||
            y < layout.viewBox.y ||
            y > layout.viewBox.y + layout.height
        )
    )
    .map((item) => item.name);

describe('layoutUpright', () => {
  it('reads all 129 feelings from the seed', () => {
    expect(SEED_ROWS).toHaveLength(129);
  });

  it('keeps every label inside the view box', () => {
    const escaped = PATHS.flatMap((path) =>
      outside(layoutUpright(SEED_TREE, path)).map((name) => `${path.join('-')}: ${name}`)
    );
    expect(escaped).toEqual([]);
  });

  it('ends the frame just under its lowest label, with no empty band', () => {
    const bands = PATHS.map((path) => {
      const layout = layoutUpright(SEED_TREE, path);
      const lowest = Math.max(
        ...layout.feelings.flatMap((item) => labelBox(item).map((point) => toView(layout, point).y))
      );
      return layout.viewBox.y + layout.height - lowest;
    });
    expect(Math.max(...bands)).toBeLessThanOrEqual(FRAME_PAD + 1);
  });

  it('places the first core feeling on the right', () => {
    const xs = layoutUpright(SEED_TREE, []).feelings.map((item) => item.point.x);
    expect(xs[0]).toBe(Math.max(...xs));
  });

  it('keeps long English labels apart', () => {
    const touching = PATHS.flatMap((path) =>
      collisions(layoutUpright(ENGLISH_TREE, path)).map((pair) => `${path.join('-')}: ${pair}`)
    );
    expect(touching).toEqual([]);
  });

  it('keeps the Arabic labels apart', () => {
    const touching = PATHS.flatMap((path) =>
      collisions(layoutUpright(SEED_TREE, path)).map((pair) => `${path.join('-')}: ${pair}`)
    );
    expect(touching).toEqual([]);
  });
});
