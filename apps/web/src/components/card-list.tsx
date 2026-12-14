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

export const CARD_LIST_CLASS =
  'grid w-full grid-cols-1 gap-x-12 aria-busy:opacity-60 sm:grid-cols-2';

export function CardList({ items, emptyText, isBusy = false }: Props) {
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
        <ListCard key={item.href} title={item.title} subtitle={item.subtitle} href={item.href} />
      ))}
    </div>
  );
}
