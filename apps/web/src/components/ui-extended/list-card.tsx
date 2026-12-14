import { Badge } from '@/components/ui/badge';
import { cardVariants } from '@/components/ui/card';
import { TYPE } from '@/lib/constants/design-tokens';
import { cn } from '@/lib/utils';

export const LIST_CARD_CLASS = cn(
  cardVariants({ variant: 'row', interactive: true }),
  'group gap-1'
);

export const LIST_CARD_TITLE_CLASS = cn(
  TYPE.heading,
  'truncate-ink block text-text duration-base group-hover:text-text-muted group-hover:underline group-hover:underline-offset-4'
);

export const LIST_CARD_SUBTITLE_CLASS = cn(
  TYPE.body,
  'truncate-ink min-w-0 shrink text-text-subtle duration-base'
);

type ListCardProps = {
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
  readonly era?: string | undefined;
  readonly headingTag?: 'h2' | 'h3';
  readonly className?: string;
};

export function ListCard({
  title,
  subtitle,
  href,
  era,
  headingTag: Heading = 'h2',
  className = '',
}: ListCardProps) {
  return (
    <a href={href} className={cn(LIST_CARD_CLASS, className)}>
      <Heading className="w-full min-w-0">
        <span className={LIST_CARD_TITLE_CLASS}>{title.replaceAll('"', '')}</span>
      </Heading>
      <div className="flex w-full min-w-0 items-baseline justify-between gap-2">
        <p className={LIST_CARD_SUBTITLE_CLASS}>{subtitle}</p>
        {era !== undefined && (
          <Badge variant="outline" className="shrink-0 text-xxs text-text-subtle">
            {era}
          </Badge>
        )}
      </div>
    </a>
  );
}
