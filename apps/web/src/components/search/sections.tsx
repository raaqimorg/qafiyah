// oxlint-disable react/refs -- false positive: the props union has a `loadMoreRef` variant,
'use client';

import { Loader2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { match } from 'ts-pattern';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { trackEvent } from '@/lib/analytics/track-event';
import { cn } from '@/lib/class-names';
import { useMessages } from '@/lib/i18n/messages-context';
import { HEADING } from '@/styles/design-tokens';

import { PoemCard, PoetCard } from './result-cards';

import type { PoemSearchResult, PoetSearchResult } from '@/lib/api/schema-types';
import type React from 'react';
import type { Ref } from 'react';

type SectionProps = {
  readonly title: string;
  readonly results: readonly (PoemSearchResult | PoetSearchResult)[];
  readonly resultText: string;
  readonly isFetchingNextPage: boolean;
  readonly headingRef?: React.Ref<HTMLHeadingElement>;
} & (
  | { readonly layout: 'horizontal'; readonly loadMoreRef: Ref<HTMLDivElement> }
  | { readonly layout: 'vertical'; readonly onLoadMore: () => void; readonly hasNextPage: boolean }
);

export function SearchSection(props: SectionProps) {
  const { title, results, resultText, isFetchingNextPage, headingRef } = props;
  const messages = useMessages();
  const listRef = useRef<HTMLOListElement>(null);
  const firstNewIndex = useRef<number | null>(null);

  useEffect(() => {
    const index = firstNewIndex.current;
    if (index === null || results.length <= index) return;
    firstNewIndex.current = null;
    listRef.current?.children[index]?.querySelector<HTMLElement>('a')?.focus();
  }, [results.length]);

  if (results.length === 0) return null;
  const poetResults = results.filter(
    (result): result is PoetSearchResult => result.type === 'poet'
  );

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
        <div
          className="-mx-1 flex scrollbar-thin scrollbar-thumb-border-strong scrollbar-track-transparent flex-row gap-3 overflow-x-auto overscroll-x-contain px-1 pt-1 pb-3"
          onFocus={(event) => event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })}
        >
          <div role="list" className="flex shrink-0 flex-col gap-3">
            {[0, 1].map((row) => (
              <div key={row} className="flex gap-3">
                {poetResults
                  .filter((_, index) => index % 2 === row)
                  .map((poet) => (
                    <div
                      key={`${poet.slug}-${poet.relevance}`}
                      role="listitem"
                      className="shrink-0"
                    >
                      <PoetCard result={poet} />
                    </div>
                  ))}
              </div>
            ))}
          </div>
          <div ref={props.loadMoreRef} className="flex w-12 shrink-0 items-center justify-center">
            {isFetchingNextPage && (
              <Icon icon={Loader2} className="text-text-subtle motion-safe:animate-spin" />
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <ol ref={listRef} className="flex flex-col gap-3">
            {results.map((result, index) =>
              match(result)
                .with({ type: 'poem' }, (poem) => (
                  <li key={`${poem.slug}-${poem.relevance}`}>
                    <PoemCard result={poem} position={index + 1} />
                  </li>
                ))
                .with({ type: 'poet' }, (poet) => (
                  <li key={`${poet.slug}-${poet.relevance}`}>
                    <PoetCard result={poet} />
                  </li>
                ))
                .exhaustive()
            )}
          </ol>

          {props.hasNextPage && (
            <div className="flex justify-center py-2">
              <Button
                variant="outline"
                aria-disabled={isFetchingNextPage || undefined}
                onClick={
                  isFetchingNextPage
                    ? undefined
                    : () => {
                        firstNewIndex.current = results.length;
                        trackEvent('load_more_results', { loaded: results.length });
                        props.onLoadMore();
                      }
                }
              >
                {isFetchingNextPage && <Icon icon={Loader2} className="motion-safe:animate-spin" />}
                <span>{messages.search.loadMorePoems}</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
