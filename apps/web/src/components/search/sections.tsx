// oxlint-disable react/refs -- false positive: the props union has a `loadMoreRef` variant,
'use client';

import { Loader2 } from 'lucide-react';
import { match } from 'ts-pattern';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { HEADING } from '@/lib/constants/design-tokens';
import { useMessages } from '@/lib/i18n/messages-context';
import { cn } from '@/lib/utils';

import { PoemCard, PoetCard } from './result-cards';

import type { PoemSearchResult, PoetSearchResult } from '@/lib/api/result-types';
import type React from 'react';
import type { Ref } from 'react';

type SectionProps = {
  readonly title: string;
  readonly items: readonly (PoemSearchResult | PoetSearchResult)[];
  readonly resultText: string;
  readonly isFetchingMore: boolean;
  readonly headingRef?: React.Ref<HTMLHeadingElement>;
} & (
  | { readonly layout: 'horizontal'; readonly loadMoreRef: Ref<HTMLDivElement> }
  | { readonly layout: 'vertical'; readonly onLoadMore: () => void; readonly hasNextPage: boolean }
);

export function SearchSection(props: SectionProps) {
  const { title, items, resultText, isFetchingMore, headingRef } = props;
  const messages = useMessages();

  if (items.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex w-full flex-row items-center justify-between gap-3">
        <h2 ref={headingRef} tabIndex={-1} className={cn(HEADING.label, 'focus:outline-none')}>
          {title}
        </h2>
        <p className="text-end text-xxs text-pretty text-text-subtle tabular-nums md:text-micro">
          {resultText}
        </p>
      </div>

      {props.layout === 'horizontal' ? (
        <div className="search-results-scroll -mx-1 flex flex-row gap-3 overflow-x-auto overscroll-x-contain px-1 py-1">
          <div className="flex shrink-0 flex-col gap-3">
            {[0, 1].map((row) => (
              <div key={row} className="flex flex-row gap-3">
                {items
                  .filter((_, index) => index % 2 === row)
                  .map((item) =>
                    match(item)
                      .with({ type: 'poet' }, (poet) => (
                        <div key={`${poet.slug}-${poet.relevance}`} className="shrink-0">
                          <PoetCard item={poet} />
                        </div>
                      ))
                      .otherwise(() => null)
                  )}
              </div>
            ))}
          </div>
          <div ref={props.loadMoreRef} className="flex w-12 shrink-0 items-center justify-center">
            {isFetchingMore && (
              <Icon icon={Loader2} className="text-text-subtle motion-safe:animate-spin" />
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((item, index) =>
            match(item)
              .with({ type: 'poem' }, (poem) => (
                <PoemCard key={`${poem.slug}-${poem.relevance}`} item={poem} number={index + 1} />
              ))
              .with({ type: 'poet' }, (poet) => (
                <PoetCard key={`${poet.slug}-${poet.relevance}`} item={poet} />
              ))
              .exhaustive()
          )}

          {props.hasNextPage &&
            (isFetchingMore ? (
              <div className="flex items-center justify-center py-4">
                <Icon icon={Loader2} className="text-text-subtle motion-safe:animate-spin" />
              </div>
            ) : (
              <div className="flex justify-center py-2">
                <Button variant="outline" onClick={props.onLoadMore}>
                  {messages.search.loadMorePoems}
                </Button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
