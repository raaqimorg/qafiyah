'use client';

import { Fragment } from 'react';

import { hasArabicLetters } from '@/lib/arabic';
import { HIGHLIGHT_MARK } from '@/lib/constants/design-tokens';
import { searchTextDir } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { splitHighlightedParts } from '@/lib/search/highlighted-terms';
import { cn } from '@/lib/utils';
import { DEFAULT_LOCALE } from '@qafiyah/config';

export { mergeAdjacentMarks } from '@/lib/search/highlighted-terms';

type Props = {
  readonly text: string;
  readonly className?: string;
};

export function HighlightedText({ text, className = '' }: Props) {
  const messages = useMessages();
  const parts = splitHighlightedParts(text);

  const renderedParts = parts.map((part, index) => {
    const isHighlighted = index % 2 === 1;

    const segments = part.split('*');

    return (
      // oxlint-disable-next-line react/no-array-index-key -- parts come from a stable text split, order is fixed and content can repeat
      <Fragment key={`part-${index}-${part.slice(0, 10)}`}>
        {segments.map((segment, segmentIndex) => (
          // oxlint-disable-next-line react/no-array-index-key -- segment order within a part is fixed by the source string
          <Fragment key={`seg-${index}-${segmentIndex}-${segment.slice(0, 5)}`}>
            {segmentIndex > 0 && (
              <span className="mx-1 inline-block py-1 text-text-subtle">{'-'}</span>
            )}
            {isHighlighted ? (
              <mark className={HIGHLIGHT_MARK}>{segment}</mark>
            ) : (
              <span className="py-0.5">{segment}</span>
            )}
          </Fragment>
        ))}
      </Fragment>
    );
  });

  const isArabicOnTranslatedPage = messages.locale !== DEFAULT_LOCALE && hasArabicLetters(text);

  return (
    <div
      className={cn(className)}
      lang={isArabicOnTranslatedPage ? DEFAULT_LOCALE : undefined}
      dir={isArabicOnTranslatedPage ? 'rtl' : searchTextDir(messages.locale)}
      style={{ userSelect: 'text' }}
    >
      {renderedParts}
    </div>
  );
}
