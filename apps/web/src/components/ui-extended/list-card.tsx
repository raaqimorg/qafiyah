import { ArabicRuns } from '@/components/ui-extended/arabic-runs';
import { Badge } from '@/components/ui/badge';
import { cardVariants } from '@/components/ui/card';
import { cleanPoemTitle } from '@/lib/poem-title';
import { cn } from '@/lib/utils';

import type { ReactNode } from 'react';

const LIST_CARD_CLASS = cn(
  cardVariants({ variant: 'row', interactive: true }),
  'group row-span-2 grid grid-rows-subgrid content-start gap-1'
);

export const LIST_CARD_TITLE_CLASS = cn(
  'text-heading',
  'line-clamp-ink-2 text-text transition-colors duration-base group-hover:text-text-muted group-hover:underline group-hover:underline-offset-4'
);

const LIST_CARD_SUBTITLE_CLASS = cn(
  'text-body',
  'truncate-ink min-w-0 shrink text-text-subtle transition-colors duration-base'
);

type ListCardProps = {
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly href: string;
  readonly era?: string | undefined;
  readonly headingTag?: 'h2' | 'h3' | 'none';
  readonly titleLang?: string | undefined;
  readonly subtitleLang?: string | undefined;
  readonly rel?: string | undefined;
  readonly className?: string;
};

export function ListCard({
  title,
  subtitle,
  href,
  era,
  headingTag = 'h2',
  titleLang,
  subtitleLang,
  rel,
  className = '',
}: ListCardProps) {
  const cleanTitle = cleanPoemTitle(title);
  const titleText = (
    <span lang={titleLang} className={LIST_CARD_TITLE_CLASS}>
      {titleLang === undefined ? <ArabicRuns text={cleanTitle} /> : cleanTitle}
    </span>
  );
  const hasSubtitleRow = subtitle !== undefined || era !== undefined;
  return (
    <a href={href} rel={rel} className={cn(LIST_CARD_CLASS, className)}>
      {headingTag === 'none' ? titleText : <Heading tag={headingTag}>{titleText}</Heading>}
      {hasSubtitleRow && (
        <div className="flex w-full min-w-0 items-baseline justify-between gap-2">
          {subtitle !== undefined && (
            <p lang={subtitleLang} className={LIST_CARD_SUBTITLE_CLASS}>
              {subtitle}
            </p>
          )}
          {era !== undefined && (
            <span className="flex max-w-1/2 shrink-0">
              <Badge>{era}</Badge>
            </span>
          )}
        </div>
      )}
    </a>
  );
}

function Heading({
  tag: Tag,
  children,
}: {
  readonly tag: 'h2' | 'h3';
  readonly children: ReactNode;
}) {
  return <Tag className="w-full min-w-0">{children}</Tag>;
}
