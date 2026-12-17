import { ChevronDown } from 'lucide-react';

import { ListCard } from '@/components/ui-extended/list-card';
import { StateMessage } from '@/components/ui-extended/state-message';
import { cn } from '@/lib/class-names';
import { HEADING } from '@/styles/design-tokens';

import type { LucideIcon } from 'lucide-react';

export type CardListItem = {
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
  readonly era?: string | undefined;
};

type Props = {
  readonly items: readonly CardListItem[];
  readonly emptyText: string;
  readonly emptyIcon?: LucideIcon | undefined;
  readonly isBusy?: boolean | undefined;
  readonly headingTag?: 'h2' | 'h3';
  readonly id?: string | undefined;
};

const BUSY_DIM = 'aria-busy:opacity-60';
const SCROLL_TARGET = 'scroll-mt-6 focus:outline-none';

export const CARD_LIST_CLASS = cn('grid w-full grid-cols-1 gap-x-columns sm:grid-cols-2', BUSY_DIM);

export function CardList({
  items,
  emptyText,
  emptyIcon,
  isBusy = false,
  headingTag = 'h2',
  id,
}: Props) {
  const target = id === undefined ? {} : { id, tabIndex: -1 };
  if (items.length === 0) {
    return (
      <div
        {...target}
        aria-busy={isBusy ? true : undefined}
        className={cn(BUSY_DIM, SCROLL_TARGET)}
      >
        <StateMessage variant="empty" text={emptyText} icon={emptyIcon} />
      </div>
    );
  }
  return (
    <ul
      {...target}
      className={cn(CARD_LIST_CLASS, SCROLL_TARGET)}
      aria-busy={isBusy ? true : undefined}
    >
      {items.map((item) => (
        <li key={item.href}>
          <ListCard
            title={item.title}
            subtitle={item.subtitle}
            era={item.era}
            href={item.href}
            headingTag={headingTag}
          />
        </li>
      ))}
    </ul>
  );
}

type SectionProps = {
  readonly heading: string;
  readonly items: readonly CardListItem[];
  readonly emptyText?: string | undefined;
  readonly collapsed?: boolean;
};

export function CardListSection({ heading, items, emptyText, collapsed = false }: SectionProps) {
  if (items.length === 0 && emptyText === undefined) return null;
  if (collapsed) {
    return (
      <details className="group w-full">
        <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm focus-ring select-none [&::-webkit-details-marker]:hidden hover:[&>h2]:text-text">
          <h2 className={HEADING.label}>{heading}</h2>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-text-muted group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-fast"
          />
        </summary>
        <div className="pt-2">
          <CardList items={items} emptyText={emptyText ?? ''} headingTag="h3" />
        </div>
      </details>
    );
  }
  return (
    <section className="flex w-full flex-col gap-2">
      <h2 className={HEADING.label}>{heading}</h2>
      <CardList items={items} emptyText={emptyText ?? ''} headingTag="h3" />
    </section>
  );
}
