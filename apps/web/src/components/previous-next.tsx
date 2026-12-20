import { cardVariants } from '@/components/ui/card';
import { cn } from '@/lib/class-names';
import { useMessages } from '@/lib/i18n/messages-context';

import type { PaginationView } from '@/lib/lists/pagination';
import type { Locale } from '@qafiyah/config';
import type React from 'react';

type Side = {
  readonly href: string | undefined;
  readonly label: string;
  readonly title?: string | undefined;
  readonly emptyTitle?: string | undefined;
};

type Props = {
  readonly label: string;
  readonly previous: Side;
  readonly next: Side;
  readonly center?: React.ReactNode;
  readonly onLinkClick?: ((event: React.MouseEvent<HTMLAnchorElement>) => void) | undefined;
  readonly className?: string | undefined;
};

const BOX = 'flex min-h-control-md min-w-0 flex-col justify-center px-3 py-2';
const LINK_CLASS = cn(
  cardVariants({ variant: 'boxed', interactive: true }),
  BOX,
  'text-text-muted'
);
const DISABLED_CLASS = cn(
  cardVariants({ variant: 'boxed' }),
  BOX,
  'pointer-events-none text-text-subtle opacity-50'
);

function PreviousNextSide({
  side,
  rel,
  titled,
  onLinkClick,
}: {
  readonly side: Side;
  readonly rel: 'prev' | 'next';
  readonly titled: boolean;
  readonly onLinkClick: Props['onLinkClick'];
}) {
  const layout = cn(
    titled && '-mx-2 sm:flex-1 sm:basis-0',
    rel === 'next' ? 'items-end text-end' : 'items-start text-start'
  );
  const secondLine = side.href === undefined ? side.emptyTitle : side.title;
  const content = titled ? (
    <>
      <span className="text-micro text-text-subtle">{side.label}</span>
      <span className="truncate-ink self-stretch">{secondLine}</span>
    </>
  ) : (
    side.label
  );

  if (side.href === undefined) {
    return (
      <span aria-hidden="true" aria-disabled="true" className={cn(DISABLED_CLASS, layout)}>
        {content}
      </span>
    );
  }
  return (
    <a href={side.href} rel={rel} className={cn(LINK_CLASS, layout)} onClick={onLinkClick}>
      {content}
    </a>
  );
}

export function PreviousNext({ label, previous, next, center, onLinkClick, className }: Props) {
  if (previous.href === undefined && next.href === undefined) return null;
  const titled = [previous, next].some(
    (side) => side.title !== undefined || side.emptyTitle !== undefined
  );
  return (
    <nav
      aria-label={label}
      className={cn(
        'flex w-full flex-wrap items-center justify-between gap-x-columns gap-y-4 text-caption',
        titled && 'flex-col flex-nowrap items-stretch sm:flex-row sm:items-center',
        !titled && 'md:text-body',
        className
      )}
    >
      <PreviousNextSide side={previous} rel="prev" titled={titled} onLinkClick={onLinkClick} />
      {center}
      <PreviousNextSide side={next} rel="next" titled={titled} onLinkClick={onLinkClick} />
    </nav>
  );
}

export function Pagination({
  nextUrl,
  previousUrl,
  pageNumber,
  pageCount,
  onLinkClick,
  locale,
}: PaginationView & {
  readonly onLinkClick?: Props['onLinkClick'];
  readonly locale?: Locale | undefined;
}) {
  const messages = useMessages(locale);
  const { layout } = messages;
  return (
    <PreviousNext
      label={layout.pagination}
      previous={{ href: previousUrl, label: layout.previousPage }}
      next={{ href: nextUrl, label: layout.nextPage }}
      center={
        <span aria-current="page" className="text-text-subtle tabular-nums">
          {layout.pageOf(messages.number(pageNumber), messages.number(pageCount))}
        </span>
      }
      onLinkClick={onLinkClick}
    />
  );
}
