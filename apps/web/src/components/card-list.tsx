import { ListCard } from '@/components/ui-extended/list-card';
import { StateMessage } from '@/components/ui-extended/state-message';
import { HEADING } from '@/lib/constants/design-tokens';
import { cn } from '@/lib/utils';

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
};

const BUSY_DIM = 'aria-busy:opacity-60';

export const CARD_LIST_CLASS = cn('grid w-full grid-cols-1 gap-x-columns sm:grid-cols-2', BUSY_DIM);

export const CARD_LIST_ITEM_CLASS = 'row-span-2 grid grid-rows-subgrid';

export function CardList({
  items,
  emptyText,
  emptyIcon,
  isBusy = false,
  headingTag = 'h2',
}: Props) {
  if (items.length === 0) {
    return (
      <div aria-busy={isBusy ? true : undefined} className={BUSY_DIM}>
        <StateMessage variant="empty" text={emptyText} icon={emptyIcon} />
      </div>
    );
  }
  return (
    <ul className={CARD_LIST_CLASS} aria-busy={isBusy ? true : undefined}>
      {items.map((item) => (
        <li key={item.href} className={CARD_LIST_ITEM_CLASS}>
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
};

export function CardListSection({ heading, items, emptyText }: SectionProps) {
  if (items.length === 0 && emptyText === undefined) return null;
  return (
    <section className="flex w-full flex-col gap-6 xl:gap-8">
      <h2 className={HEADING.group}>{heading}</h2>
      <CardList items={items} emptyText={emptyText ?? ''} headingTag="h3" />
    </section>
  );
}
