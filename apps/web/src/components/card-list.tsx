import { ListCard } from '@/components/ui-extended/list-card';
import { StateMessage } from '@/components/ui-extended/state-message';
import { TYPE } from '@/lib/constants/design-tokens';

export type CardListItem = {
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
  readonly era?: string | undefined;
};

type Props = {
  readonly items: readonly CardListItem[];
  readonly emptyText: string;
  readonly isBusy?: boolean | undefined;
  readonly headingTag?: 'h2' | 'h3';
};

export const CARD_LIST_CLASS =
  'grid w-full grid-cols-1 gap-x-12 aria-busy:opacity-60 sm:grid-cols-2';

export function CardList({ items, emptyText, isBusy = false, headingTag = 'h2' }: Props) {
  if (items.length === 0) {
    return (
      <div aria-busy={isBusy ? true : undefined} className="aria-busy:opacity-60">
        <StateMessage variant="empty" text={emptyText} />
      </div>
    );
  }
  return (
    <div className={CARD_LIST_CLASS} aria-busy={isBusy ? true : undefined}>
      {items.map((item) => (
        <ListCard
          key={item.href}
          title={item.title}
          subtitle={item.subtitle}
          era={item.era}
          href={item.href}
          headingTag={headingTag}
        />
      ))}
    </div>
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
      <h2 className={`${TYPE.heading} text-text`}>{heading}</h2>
      <CardList items={items} emptyText={emptyText ?? ''} headingTag="h3" />
    </section>
  );
}
