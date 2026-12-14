import type { Feeling } from '@/lib/feelings/feeling-tree';

export type Depth = 1 | 2 | 3;

export type Point = { readonly x: number; readonly y: number };

type ViewBox = {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
};

export type PlacedFeeling = {
  readonly key: string;
  readonly path: readonly number[];
  readonly slug: string;
  readonly name: string;
  readonly depth: Depth;
  readonly point: Point;
  readonly from: Point;
};

export type UprightLayout = {
  readonly viewBox: ViewBox;
  readonly items: readonly PlacedFeeling[];
  readonly scale: number;
  readonly anchor: Point;
  readonly height: number;
  readonly transform: string;
};

export const FONT_SIZE_BY_DEPTH = { 1: 26, 2: 22, 3: 21 } as const satisfies Record<Depth, number>;

export const TRUNK_LABEL_Y = -74;
export const STEM_TOP_Y = -52;

const VIEW_BOX = {
  narrow: { x: -400, y: -180, w: 800, h: 900 },
  wide: { x: -490, y: -100, w: 980, h: 620 },
} as const satisfies Record<'narrow' | 'wide', ViewBox>;

const ORIGIN: Point = { x: 0, y: 0 };
const TRUNK_BOUNDS: readonly Point[] = [
  { x: -90, y: -96 },
  { x: 90, y: -96 },
];
const MAX_ZOOM = 1.7;
const FIT_MARGIN = 0.94;
export const FRAME_PAD = 14;
const GLYPH_WIDTH_RATIO = 0.55;
const LEAF_DROP = 140;
const LABEL_GAP = 12;
const LINE_HEIGHT_RATIO = 1.5;

const round = (value: number): number => Math.round(value * 10) / 10;

const dome = (x: number, base: number, lift: number, half: number): number =>
  round(base - lift * Math.sqrt(Math.max(0, 1 - (x / half) ** 2)));

function rowPositionsRightToLeft(
  count: number,
  center: number,
  step: number,
  xMax: number
): number[] {
  const start = Math.max(
    -xMax,
    Math.min(center - (step * (count - 1)) / 2, xMax - step * (count - 1))
  );
  return Array.from({ length: count }, (_, index) => round(start + step * (count - 1 - index)));
}

const textWidth = (name: string, depth: Depth): number =>
  name.length * FONT_SIZE_BY_DEPTH[depth] * GLYPH_WIDTH_RATIO;

function spacedStep(
  feelings: readonly Feeling[],
  depth: Depth,
  base: number,
  stagger: boolean
): number {
  const widths = feelings.map((feeling) => textWidth(feeling.name, depth));
  const reach = stagger ? 2 : 1;
  const needs = widths.flatMap((width, index) => {
    const next = widths[index + reach];
    return next === undefined ? [] : [((width + next) / 2 + LABEL_GAP) / reach];
  });
  return round(Math.max(base, ...needs));
}

function clearLift(
  feelings: readonly Feeling[],
  depth: Depth,
  xs: readonly number[],
  domeAt: (x: number) => number,
  base: number
): number {
  const clearance = FONT_SIZE_BY_DEPTH[depth] * LINE_HEIGHT_RATIO + LABEL_GAP / 2;
  const needs = xs.flatMap((x, index) => {
    const nextX = xs[index + 1];
    const [name, nextName] = [feelings[index]?.name, feelings[index + 1]?.name];
    if (nextX === undefined || name === undefined || nextName === undefined) return [];
    const reach = (textWidth(name, depth) + textWidth(nextName, depth)) / 2 + LABEL_GAP;
    if (Math.abs(x - nextX) >= reach) return [];
    return [clearance + Math.abs(domeAt(x) - domeAt(nextX))];
  });
  return round(Math.max(base, ...needs));
}

function fit(
  viewBox: ViewBox,
  points: readonly Point[]
): Pick<UprightLayout, 'scale' | 'anchor' | 'height' | 'transform'> {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const scale = Math.min(
    MAX_ZOOM,
    (viewBox.w * FIT_MARGIN) / Math.max(1, maxX - minX),
    (viewBox.h * FIT_MARGIN) / Math.max(1, maxY - minY)
  );
  const anchor = { x: (minX + maxX) / 2, y: minY };
  return {
    scale,
    anchor,
    height: round((maxY - minY) * scale + 2 * FRAME_PAD),
    transform: `translate(${viewBox.x + viewBox.w / 2}px, ${viewBox.y + FRAME_PAD}px) scale(${scale}) translate(${-anchor.x}px, ${-anchor.y}px)`,
  };
}

export function labelBox({ name, depth, point }: PlacedFeeling): readonly [Point, Point] {
  const half = (name.length * FONT_SIZE_BY_DEPTH[depth] * GLYPH_WIDTH_RATIO) / 2;
  return [
    { x: point.x - half, y: point.y - FONT_SIZE_BY_DEPTH[depth] },
    { x: point.x + half, y: point.y + FONT_SIZE_BY_DEPTH[depth] },
  ];
}

const flip = (point: Point): Point => ({ x: point.x, y: -point.y });

export function layoutUpright(
  tree: readonly Feeling[],
  path: readonly number[],
  narrow: boolean
): UprightLayout {
  const viewBox = narrow ? VIEW_BOX.narrow : VIEW_BOX.wide;
  const xMax = narrow ? 300 : 440;
  const step = narrow ? { 1: 66, 2: 58, 3: 70 } : { 1: 128, 2: 118, 3: 128 };
  const items: PlacedFeeling[] = [];
  const place = (
    feeling: Feeling,
    at: readonly number[],
    depth: Depth,
    point: Point,
    from: Point
  ) => {
    items.push({
      key: at.join('-'),
      path: at,
      slug: feeling.slug,
      name: feeling.name,
      depth,
      point: flip(point),
      from: flip(from),
    });
  };

  rowPositionsRightToLeft(tree.length, 0, spacedStep(tree, 1, step[1], narrow), xMax).forEach(
    (x, i) => {
      const core = tree[i];
      if (core === undefined) return;
      const corePoint = {
        x,
        y: dome(x, -120, narrow ? 30 : 90, 470) - (narrow && i % 2 === 1 ? 54 : 0),
      };
      place(core, [i], 1, corePoint, ORIGIN);
      if (path[0] !== i) return;

      const subs = core.children;
      const stagger = narrow ? subs.length > 2 : subs.length > 6;
      const subStep = spacedStep(
        subs,
        2,
        !narrow && stagger ? 98 : step[2] * (narrow && !stagger ? 2 : 1),
        stagger
      );
      const subDome = (at: number) => dome(at, narrow ? -310 : -300, 40, 520);
      const subXs = rowPositionsRightToLeft(subs.length, x, subStep, xMax);
      const staggerLift = clearLift(subs, 2, subXs, subDome, narrow ? 48 : 34);
      subXs.forEach((subX, j) => {
        const sub = subs[j];
        if (sub === undefined) return;
        const lift = stagger && j % 2 === 1 ? staggerLift : 0;
        const subPoint = { x: subX, y: subDome(subX) - lift };
        place(sub, [i, j], 2, subPoint, corePoint);
        if (path[1] !== j) return;

        const leaves = sub.children;
        const leafStagger = narrow && leaves.length > 2;
        const leafStep = spacedStep(
          leaves,
          3,
          leafStagger ? step[3] : step[3] * (narrow ? 1.6 : 1),
          leafStagger
        );
        const leafXs = rowPositionsRightToLeft(leaves.length, subX, leafStep, xMax);
        const leafLift = clearLift(leaves, 3, leafXs, () => 0, 44);
        leafXs.forEach((leafX, k) => {
          const leaf = leaves[k];
          if (leaf === undefined) return;
          const leafPoint = {
            x: leafX,
            y: subPoint.y - LEAF_DROP - (leafStagger && k % 2 === 1 ? leafLift : 0),
          };
          place(leaf, [i, j, k], 3, leafPoint, subPoint);
        });
      });
    }
  );

  const bounds = items.flatMap((item) => labelBox(item));
  return { viewBox, items, ...fit(viewBox, [...TRUNK_BOUNDS, ...bounds]) };
}

export function edgePath({ from, point }: PlacedFeeling): string {
  const middle = (from.y + point.y) / 2;
  return `M${from.x} ${from.y}C${from.x} ${middle} ${point.x} ${middle} ${point.x} ${point.y}`;
}
