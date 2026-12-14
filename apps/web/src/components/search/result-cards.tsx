'use client';

import { Badge } from '@/components/ui/badge';
import { textLinkVariants } from '@/components/ui/text-link';
import { useMessages } from '@/lib/i18n/messages-context';
import { localized } from '@/lib/i18n/page';
import { highlightedTerms } from '@/lib/search/highlighted-terms';
import { poemUrl, poetUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';

import { HighlightedText } from './highlighted-text';

import type { PoemSearchResult, PoetSearchResult } from '@/lib/api/result-types';

const cardClassname =
  'group -mx-2 flex cursor-pointer items-center justify-center overflow-hidden border-b border-border px-2 py-4 transition-colors duration-300 hover:bg-surface-hover';

const poetCardClassname =
  'group flex flex-row items-center justify-between gap-2 overflow-hidden rounded-sm border border-border p-3 transition-colors duration-300 hover:bg-surface-hover focus-ring';

const badgeClassname = 'text-xxs py-1 text-text-subtle';

export function PoemCard({ item, number }: { item: PoemSearchResult; number: number }) {
  const { title, slug, snippet, poet, meter, era } = item;
  const { locale, number: formatNumber } = useMessages();
  const href = localized(locale, poemUrl(slug, highlightedTerms(snippet)));
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the title anchor is the accessible link; the card click is a pointer convenience
    <div
      className={cardClassname}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a')) return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed) return;
        window.location.assign(href);
      }}
    >
      <div className="flex h-full w-full flex-col gap-4">
        <div className="flex flex-row items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <a
              href={href}
              className={cn(
                textLinkVariants({ variant: 'quiet' }),
                'text-body leading-snug font-bold text-text underline-offset-4 md:text-subheading md:leading-snug'
              )}
            >
              {title}
            </a>

            <a
              href={localized(locale, poetUrl(poet.slug))}
              className={cn(
                textLinkVariants({ variant: 'quiet' }),
                'w-fit text-micro text-text-muted underline-offset-4 transition-colors hover:text-text md:text-caption'
              )}
            >
              {poet.name}
            </a>
          </div>
          <span className="shrink-0 text-xxs text-text-subtle tabular-nums">
            #{formatNumber(number)}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <HighlightedText
            className="font-poem text-caption leading-relaxed text-text-muted md:text-body"
            text={snippet}
          />
          <div className="flex items-center justify-end gap-1">
            {meter.name && (
              <Badge variant="outline" className={badgeClassname}>
                {meter.name}
              </Badge>
            )}
            {era.name && (
              <Badge variant="outline" className={badgeClassname}>
                {era.name}
              </Badge>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PoetCard({ item }: { item: PoetSearchResult }) {
  const { name, slug, era } = item;
  const { locale } = useMessages();
  return (
    <a href={localized(locale, poetUrl(slug))} className={poetCardClassname}>
      <span className="flex-1 text-caption text-text transition-colors hover:underline hover:underline-offset-4 md:text-body">
        {name}
      </span>

      {era.name && <span className="shrink-0 text-xxs text-text-subtle">{era.name}</span>}
    </a>
  );
}
