import { ListCard } from '@/components/ui-extended/list-card';
import { StateMessage } from '@/components/ui-extended/state-message';

export type CardListItem = {
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
};

type Props = {
  readonly items: readonly CardListItem[];
  readonly emptyText: string;
  readonly isBusy?: boolean | undefined;
};

export const CARD_LIST_CLASS = 'w-full columns-1 gap-x-12 sm:columns-2 xl:columns-3';

export function CardList({ items, emptyText, isBusy = false }: Props) {
  if (items.length === 0) {
    return (
      <StateMessage
        variant="empty"
        text={emptyText}
        className={isBusy ? 'opacity-60' : undefined}
      />
    );
  }
  return (
    <div
      className={isBusy ? `${CARD_LIST_CLASS} opacity-60` : CARD_LIST_CLASS}
      aria-busy={isBusy ? true : undefined}
    >
      {items.map((item) => (
        <ListCard key={item.href} title={item.title} subtitle={item.subtitle} href={item.href} />
      ))}
    </div>
  );
}
