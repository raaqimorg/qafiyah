import {
  FONT_SIZE_BY_DEPTH,
  STEM_TOP_Y,
  TRUNK_LABEL_Y,
  edgePath,
  labelBox,
  layoutUpright,
  type Point,
  type UprightLayout,
} from '@/lib/feelings/upright-layout';
import { localized, messagesFor } from '@/lib/i18n/page';
import { feelingUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';
import { LOCALES, type Locale } from '@qafiyah/config';

import type { Feeling } from '@/lib/feelings/feeling-tree';

type Status = 'chosen' | 'next' | 'sibling' | 'near' | 'far' | 'resting';

const LABEL_CLASS = {
  chosen: 'fill-highlight',
  next: 'fill-text hover:fill-highlight',
  sibling: 'fill-text-subtle hover:fill-highlight',
  near: 'fill-text-subtle hover:fill-highlight',
  far: 'fill-text-subtle hover:fill-highlight',
  resting: 'fill-text hover:fill-highlight',
} as const satisfies Record<Status, string>;

const EDGE_CLASS = {
  chosen: 'stroke-highlight [stroke-width:2]',
  next: 'stroke-text-subtle opacity-85',
  sibling: 'stroke-text-subtle opacity-45',
  near: 'stroke-text-subtle opacity-25',
  far: 'stroke-text-subtle opacity-10',
  resting: 'stroke-text-subtle opacity-50',
} as const satisfies Record<Status, string>;

const TRUNK_FONT_SIZE = 26;
const TRUNK_HIT_HALF_WIDTH = 90;
const LINK_CLASS = cn(
  'group outline-hidden transition-opacity',
  'data-leaving:pointer-events-none data-leaving:opacity-0 data-leaving:duration-(--leave-ms) data-leaving:ease-out'
);

const HIT_AREA_PAD = 5;
const HIT_AREA_CLASS =
  'fill-transparent stroke-transparent [stroke-width:2] group-focus-visible:stroke-text';

function HitArea({ box }: { readonly box: readonly [Point, Point] }) {
  const [start, end] = box;
  return (
    <rect
      x={start.x}
      y={start.y - HIT_AREA_PAD}
      width={end.x - start.x}
      height={end.y - start.y + 2 * HIT_AREA_PAD}
      rx={6}
      vectorEffect="non-scaling-stroke"
      className={HIT_AREA_CLASS}
    />
  );
}

const startsWith = (path: readonly number[], prefix: readonly number[]): boolean =>
  prefix.length <= path.length && prefix.every((value, index) => path[index] === value);

function statusOf(nodePath: readonly number[], path: readonly number[]): Status {
  if (startsWith(path, nodePath)) return 'chosen';
  const parent = nodePath.slice(0, -1);
  if (startsWith(path, parent)) return parent.length === path.length ? 'next' : 'sibling';
  if (path.length === 0) return 'resting';
  return nodePath[0] === path[0] ? 'near' : 'far';
}

type Variant = 'wide' | 'narrow';

type FeelingTreeProps = {
  readonly variant: Variant;
  readonly layout: UprightLayout;
  readonly path: readonly number[];
  readonly className: string;
  readonly locale: Locale;
};

function FeelingTree({ variant, layout, path, className, locale }: FeelingTreeProps) {
  const trunkLabel = messagesFor(locale).feelings.tree;
  const { viewBox } = layout;
  const nodeId = (part: string, key: string): string => `feeling-${variant}-${part}-${key}`;
  return (
    <div
      id={`feeling-frame-${variant}`}
      style={{ aspectRatio: `${viewBox.w} / ${layout.height}` }}
      className={cn(
        'overflow-hidden motion-safe:transition-[aspect-ratio] motion-safe:duration-700 motion-safe:ease-in-out',
        className
      )}
    >
      <svg
        id={`feeling-tree-${variant}`}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        direction={LOCALES[locale].dir}
        role="group"
        aria-label={trunkLabel}
        className="block h-auto w-full select-none"
      >
        <g
          id={`feeling-zoom-${variant}`}
          className="motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-in-out"
          style={{
            transform: layout.transform,
            transformOrigin: '0 0',
            transformBox: 'view-box',
          }}
        >
          <path
            d={`M0 ${STEM_TOP_Y} L0 0`}
            fill="none"
            strokeLinecap="round"
            className="stroke-highlight [stroke-width:2]"
          />
          {layout.items.map((item) => (
            <path
              key={item.key}
              id={nodeId('edge', item.key)}
              data-feeling-node=""
              d={edgePath(item)}
              fill="none"
              pathLength={1}
              strokeDasharray={1}
              strokeLinecap="round"
              style={{ animationDelay: `${item.depth === 1 ? 0 : 120}ms` }}
              className={cn(
                'transition-opacity duration-500 motion-safe:data-entering:animate-feeling-draw',
                'data-leaving:pointer-events-none data-leaving:opacity-0 data-leaving:duration-(--leave-ms) data-leaving:ease-out',
                EDGE_CLASS[statusOf(item.path, path)]
              )}
            />
          ))}
          <a href={localized(locale, feelingUrl())} className={LINK_CLASS}>
            <HitArea
              box={[
                { x: -TRUNK_HIT_HALF_WIDTH, y: TRUNK_LABEL_Y - TRUNK_FONT_SIZE },
                { x: TRUNK_HIT_HALF_WIDTH, y: TRUNK_LABEL_Y + TRUNK_FONT_SIZE },
              ]}
            />
            <text
              x={0}
              y={TRUNK_LABEL_Y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={TRUNK_FONT_SIZE}
              className="cursor-pointer fill-text-muted hover:fill-text"
            >
              {trunkLabel}
            </text>
          </a>
          {layout.items.map((item) => (
            <a
              key={item.key}
              id={nodeId('label', item.key)}
              data-feeling-node=""
              href={localized(locale, feelingUrl(item.slug))}
              aria-current={
                item.path.length === path.length && startsWith(path, item.path) ? 'page' : undefined
              }
              className={LINK_CLASS}
            >
              <HitArea box={labelBox(item)} />
              <text
                x={item.point.x}
                y={item.point.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={FONT_SIZE_BY_DEPTH[item.depth]}
                strokeWidth={6}
                strokeLinejoin="round"
                style={{
                  paintOrder: 'stroke',
                  animationDelay: `${item.depth === 1 ? 250 : 380}ms`,
                }}
                className={cn(
                  'cursor-pointer stroke-surface transition-[opacity,fill] duration-500',
                  'motion-safe:in-data-entering:animate-feeling-fade',
                  LABEL_CLASS[statusOf(item.path, path)]
                )}
              >
                {item.name}
              </text>
            </a>
          ))}
        </g>
      </svg>
    </div>
  );
}

export function FeelingWheel({
  tree,
  path,
  locale,
}: {
  readonly tree: readonly Feeling[];
  readonly path: readonly number[];
  readonly locale: Locale;
}) {
  return (
    <div className="@container">
      <FeelingTree
        variant="wide"
        layout={layoutUpright(tree, path, false)}
        path={path}
        className="hidden @min-[560px]:block"
        locale={locale}
      />
      <FeelingTree
        variant="narrow"
        layout={layoutUpright(tree, path, true)}
        path={path}
        className="@min-[560px]:hidden"
        locale={locale}
      />
    </div>
  );
}
