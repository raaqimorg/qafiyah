import { textLinkVariants } from '@/components/ui/text-link';
import { cn } from '@/lib/class-names';
import { layoutColumns, type Column, type ColumnLayout } from '@/lib/feelings/column-layout';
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
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { feelingsUrl, feelingUrl } from '@/lib/urls';
import { LOCALES, type Locale } from '@qafiyah/config';

import type { FeelingNode } from '@/lib/feelings/feeling-tree';

type Status = 'chosen' | 'next' | 'sibling' | 'near' | 'far' | 'resting';

const LABEL_CLASS = {
  chosen: 'fill-brand',
  next: 'fill-text hover:fill-brand',
  sibling: 'fill-text-subtle hover:fill-brand',
  near: 'fill-text-subtle hover:fill-brand',
  far: 'fill-text-subtle hover:fill-brand',
  resting: 'fill-text hover:fill-brand',
} as const satisfies Record<Status, string>;

const EDGE_CLASS = {
  chosen: 'stroke-brand stroke-2',
  next: 'stroke-text-subtle opacity-85',
  sibling: 'stroke-text-subtle opacity-45',
  near: 'stroke-text-subtle opacity-25',
  far: 'stroke-text-subtle opacity-10',
  resting: 'stroke-text-subtle opacity-50',
} as const satisfies Record<Status, string>;

const LEAVING_CLASS =
  'data-leaving:pointer-events-none data-leaving:opacity-0 data-leaving:duration-(--leave-duration) data-leaving:ease-out';

const TRUNK_FONT_SIZE = 26;
const TRUNK_HIT_HALF_WIDTH = 90;
const LINK_CLASS = cn('group outline-hidden transition-opacity', LEAVING_CLASS);

const HIT_AREA_PAD = 8;
const HIT_AREA_CLASS =
  'fill-transparent stroke-transparent stroke-2 group-focus-visible:stroke-text';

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

type FeelingTreeProps = {
  readonly layout: UprightLayout;
  readonly path: readonly number[];
  readonly locale: Locale;
};

const wideId = (part: string, key: string): string => `feeling-wide-${part}-${key}`;

function FeelingTree({ layout, path, locale }: FeelingTreeProps) {
  const wheelLabel = messagesFor(locale).feelings.wheel;
  const { viewBox } = layout;
  return (
    <div
      id="feeling-frame-wide"
      style={{ aspectRatio: `${viewBox.w} / ${layout.height}` }}
      className="hidden overflow-hidden motion-safe:transition-[aspect-ratio] motion-safe:duration-slow motion-safe:ease-in-out @min-feeling-wide:pointer-fine:block"
    >
      <svg
        id="feeling-tree-wide"
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        direction={LOCALES[locale].dir}
        role="group"
        aria-label={wheelLabel}
        className="block h-auto w-full select-none"
      >
        <g
          id="feeling-zoom-wide"
          className="motion-safe:transition-transform motion-safe:duration-slow motion-safe:ease-in-out"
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
            className="stroke-brand stroke-2"
          />
          {layout.feelings.map((item) => (
            <path
              key={item.key}
              id={wideId('edge', item.key)}
              data-feeling-node=""
              d={edgePath(item)}
              fill="none"
              pathLength={1}
              strokeDasharray={1}
              strokeLinecap="round"
              style={{ animationDelay: `${item.depth === 1 ? 0 : 120}ms` }}
              className={cn(
                'motion-safe:transition-opacity motion-safe:duration-slow motion-safe:data-entering:animate-feeling-draw',
                LEAVING_CLASS,
                EDGE_CLASS[statusOf(item.path, path)]
              )}
            />
          ))}
          <a href={pathForLocale(locale, feelingsUrl())} className={LINK_CLASS}>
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
              {wheelLabel}
            </text>
          </a>
          {layout.feelings.map((item) => (
            <a
              key={item.key}
              id={wideId('label', item.key)}
              data-feeling-node=""
              href={pathForLocale(locale, feelingUrl(item.slug))}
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
                  'cursor-pointer stroke-surface motion-safe:transition-[opacity,fill] motion-safe:duration-slow',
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

const COLUMN_START = { 0: 0, 1: 34, 2: 68 } as const satisfies Record<Column, number>;
const COLUMN_WIDTH = 32;
const SPINE_X = 1.5;
const LABEL_INSET = 4;
const TRUNK_BOTTOM = 0.85;

const COLUMN_LABEL_CLASS = {
  chosen: 'bg-brand-soft text-text',
  next: 'text-text hover:text-brand',
  sibling: 'text-text-subtle hover:text-brand',
  near: 'text-text-subtle hover:text-brand',
  far: 'text-text-subtle hover:text-brand',
  resting: 'text-text hover:text-brand',
} as const satisfies Record<Status, string>;

const COLUMN_LINK_CLASS = cn(
  'absolute flex h-control-md items-center rounded-md px-0.5 text-label hyphens-auto focus-ring',
  'motion-safe:transition-[top,opacity,color,background-color] motion-safe:duration-slow motion-safe:data-entering:animate-feeling-fade',
  LEAVING_CLASS
);

const LINE_CLASS = cn(
  'motion-safe:transition-opacity motion-safe:duration-slow motion-safe:data-entering:animate-feeling-fade',
  LEAVING_CLASS
);
const ROUTE_CLASS = EDGE_CLASS.chosen;
const BRANCH_CLASS = EDGE_CLASS.resting;

const rowTop = (row: number): string => `calc(var(--spacing-control-md) * ${row + 1})`;
const rowMiddle = (row: number): number => row + 1.5;
const spineX = (column: Column): number => COLUMN_START[column] + SPINE_X;

type Spine = {
  readonly column: Column;
  readonly top: number;
  readonly bottom: number;
  readonly from: number;
  readonly parentColumn: Column | null;
  readonly to: number | null;
};

function spinesOf(layout: ColumnLayout, path: readonly number[]): readonly Spine[] {
  return ([0, 1, 2] as const).flatMap((column) => {
    const items = layout.feelings.filter((item) => item.column === column);
    const first = items[0];
    const last = items.at(-1);
    if (first === undefined || last === undefined) return [];
    const from = first.parent === null ? TRUNK_BOTTOM : rowMiddle(first.parent.row);
    const chosen = items.find((item) => startsWith(path, item.path));
    return [
      {
        column,
        top: column === 0 ? TRUNK_BOTTOM : rowMiddle(first.row),
        bottom: rowMiddle(last.row),
        from,
        parentColumn: first.parent?.column ?? null,
        to: chosen === undefined ? null : rowMiddle(chosen.row),
      },
    ];
  });
}

function Line({
  id,
  d,
  className,
}: {
  readonly id: string;
  readonly d: string;
  readonly className: string;
}) {
  return (
    <path
      id={id}
      data-feeling-node=""
      d={d}
      fill="none"
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
      className={cn(LINE_CLASS, className)}
    />
  );
}

const narrowId = (part: string, key: string | number): string => `feeling-narrow-${part}-${key}`;

function ColumnTree({ tree, path, locale }: FeelingWheelProps) {
  const wheelLabel = messagesFor(locale).feelings.wheel;
  const layout = layoutColumns(tree, path);
  return (
    <nav
      id="feeling-frame-narrow"
      aria-label={wheelLabel}
      style={{ height: rowTop(layout.rows) }}
      className="relative hidden motion-safe:transition-[height] motion-safe:duration-slow @min-feeling-columns:block @min-feeling-wide:pointer-fine:hidden"
    >
      <svg
        aria-hidden="true"
        viewBox={`0 0 100 ${layout.rows + 1}`}
        preserveAspectRatio="none"
        style={LOCALES[locale].dir === 'rtl' ? { transform: 'scaleX(-1)' } : undefined}
        className="pointer-events-none absolute inset-0 size-full"
      >
        {spinesOf(layout, path).map((spine) => {
          const x = spineX(spine.column);
          const resting = spine.column === 0 && path.length === 0;
          return (
            <g key={spine.column}>
              <Line
                id={narrowId('spine', spine.column)}
                d={`M${x} ${spine.top}V${spine.bottom}`}
                className={resting ? ROUTE_CLASS : BRANCH_CLASS}
              />
              {spine.to !== null && (
                <Line
                  id={narrowId('route', spine.column)}
                  d={`M${x} ${spine.from}V${spine.to}`}
                  className={ROUTE_CLASS}
                />
              )}
              {spine.parentColumn !== null && (
                <Line
                  id={narrowId('link', spine.column)}
                  d={`M${COLUMN_START[spine.parentColumn] + COLUMN_WIDTH} ${spine.from}H${x}`}
                  className={ROUTE_CLASS}
                />
              )}
            </g>
          );
        })}
        {layout.feelings.map((item) => (
          <Line
            key={item.key}
            id={narrowId('edge', item.key)}
            d={`M${spineX(item.column)} ${rowMiddle(item.row)}H${COLUMN_START[item.column] + LABEL_INSET}`}
            className={startsWith(path, item.path) ? ROUTE_CLASS : BRANCH_CLASS}
          />
        ))}
      </svg>
      <a
        href={pathForLocale(locale, feelingsUrl())}
        style={{ insetInlineStart: 0, top: 0 }}
        className={cn(TRUNK_LINK_CLASS, 'absolute')}
      >
        {wheelLabel}
      </a>
      {layout.feelings.map((item) => (
        <a
          key={item.key}
          id={narrowId('label', item.key)}
          data-feeling-node=""
          href={pathForLocale(locale, feelingUrl(item.slug))}
          aria-current={
            item.path.length === path.length && startsWith(path, item.path) ? 'page' : undefined
          }
          style={{
            insetInlineStart: `${COLUMN_START[item.column] + LABEL_INSET}%`,
            width: `${COLUMN_WIDTH - LABEL_INSET}%`,
            top: rowTop(item.row),
          }}
          className={cn(COLUMN_LINK_CLASS, COLUMN_LABEL_CLASS[statusOf(item.path, path)])}
        >
          <span className="min-w-0 wrap-break-word">{item.name}</span>
        </a>
      ))}
    </nav>
  );
}

const TRUNK_LINK_CLASS = cn(textLinkVariants({ variant: 'nav' }), 'px-1.5 text-caption');

const STACKED_LINK_CLASS =
  'flex min-h-control-md items-center rounded-md px-1.5 py-1 text-label wrap-break-word focus-ring';

function StackedList({
  feelings,
  parentPath,
  path,
  locale,
}: {
  readonly feelings: readonly FeelingNode[];
  readonly parentPath: readonly number[];
  readonly path: readonly number[];
  readonly locale: Locale;
}) {
  return (
    <ul className={cn(parentPath.length > 0 && 'ms-2.5 border-s border-border-strong ps-2.5')}>
      {feelings.map((feeling, index) => {
        const itemPath = [...parentPath, index];
        const isOnPath = startsWith(path, itemPath);
        const isCurrent = isOnPath && itemPath.length === path.length;
        const status = isOnPath && !isCurrent ? 'resting' : statusOf(itemPath, path);
        return (
          <li key={feeling.slug}>
            <a
              href={pathForLocale(locale, feelingUrl(feeling.slug))}
              aria-current={isCurrent ? 'page' : undefined}
              className={cn(STACKED_LINK_CLASS, COLUMN_LABEL_CLASS[status])}
            >
              {feeling.name}
            </a>
            {isOnPath && feeling.children.length > 0 && (
              <StackedList
                feelings={feeling.children}
                parentPath={itemPath}
                path={path}
                locale={locale}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function StackedTree({ tree, path, locale }: FeelingWheelProps) {
  const wheelLabel = messagesFor(locale).feelings.wheel;
  return (
    <nav id="feeling-frame-stacked" aria-label={wheelLabel} className="@min-feeling-columns:hidden">
      <a href={pathForLocale(locale, feelingsUrl())} className={TRUNK_LINK_CLASS}>
        {wheelLabel}
      </a>
      <StackedList feelings={tree} parentPath={[]} path={path} locale={locale} />
    </nav>
  );
}

type FeelingWheelProps = {
  readonly tree: readonly FeelingNode[];
  readonly path: readonly number[];
  readonly locale: Locale;
};

export function FeelingWheel({ tree, path, locale }: FeelingWheelProps) {
  return (
    <div className="@container">
      <FeelingTree layout={layoutUpright(tree, path)} path={path} locale={locale} />
      <ColumnTree tree={tree} path={path} locale={locale} />
      <StackedTree tree={tree} path={path} locale={locale} />
    </div>
  );
}
