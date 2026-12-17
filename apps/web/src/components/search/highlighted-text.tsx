'use client';

import { Fragment } from 'react';

import { hasArabicLetters } from '@/lib/arabic';
import { cn } from '@/lib/class-names';
import { searchTextDirection } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { splitHighlightedRuns } from '@/lib/search/highlighted-words';
import { HIGHLIGHT_MARK } from '@/styles/design-tokens';
import { DEFAULT_LOCALE } from '@qafiyah/config';

type Props = {
  readonly text: string;
  readonly className?: string;
};

export function HighlightedText({ text, className = '' }: Props) {
  const messages = useMessages();
  const runs = splitHighlightedRuns(text);

  const renderedRuns = runs.map((run, index) => {
    const isHighlighted = index % 2 === 1;

    const verseParts = run.split('*');

    return (
      // oxlint-disable-next-line react/no-array-index-key -- runs come from a stable text split, order is fixed and content can repeat
      <Fragment key={`run-${index}-${run.slice(0, 10)}`}>
        {verseParts.map((versePart, verseIndex) => (
          // oxlint-disable-next-line react/no-array-index-key -- verse part order within a run is fixed by the source string
          <Fragment key={`part-${index}-${verseIndex}-${versePart.slice(0, 5)}`}>
            {verseIndex > 0 && <span className="mx-1 text-text-subtle">{'-'}</span>}
            {isHighlighted ? (
              <mark className={HIGHLIGHT_MARK}>{versePart}</mark>
            ) : (
              <span>{versePart}</span>
            )}
          </Fragment>
        ))}
      </Fragment>
    );
  });

  const isArabicOnTranslatedPage = messages.locale !== DEFAULT_LOCALE && hasArabicLetters(text);

  return (
    <div
      className={cn('select-text', className)}
      lang={isArabicOnTranslatedPage ? DEFAULT_LOCALE : undefined}
      dir={isArabicOnTranslatedPage ? 'rtl' : searchTextDirection(messages.locale)}
    >
      {renderedRuns}
    </div>
  );
}
