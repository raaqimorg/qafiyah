import { Check, Copy } from 'lucide-react';

import { ICON_STROKE_WIDTH } from '@/components/ui/icon';
import { iconButtonVariants } from '@/components/ui/icon-button';
import { SITE_URL } from '@/lib/constants/config';
import { formatPoemText } from '@/lib/constants/copy';
import { TYPE } from '@/lib/constants/design-tokens';
import { jumpTerm } from '@/lib/feelings/jump-term';
import { localized, messagesFor } from '@/lib/i18n/page';
import { poemUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';
import { LOCALES } from '@qafiyah/config';

import type { FeelingVerseRow } from '@/lib/server/feelings';
import type { Locale } from '@qafiyah/config';

export function verseCopyText(
  verse: Pick<FeelingVerseRow, 'parts' | 'poet' | 'poem'>,
  locale: Locale
): string {
  return `${formatPoemText([verse.parts], verse.poet.name)}\n${SITE_URL}${localized(locale, poemUrl(verse.poem.slug))}`;
}

export function FeelingVerseItem({
  verse,
  locale,
}: {
  readonly verse: FeelingVerseRow;
  readonly locale: Locale;
}) {
  const text = messagesFor(locale).feelingVerse;
  const halves = verse.parts.length === 2;
  const staggered = halves && LOCALES[locale].dir === 'rtl';
  return (
    <li className="group/card relative -mx-2 flex flex-col gap-3 border-b border-border px-2 py-5 transition-colors duration-300 hover:bg-surface-hover">
      <p className={cn(TYPE.micro, 'text-highlight')}>{verse.feeling.name}</p>
      <a
        href={localized(locale, poemUrl(verse.poem.slug, [jumpTerm(verse.parts)]))}
        className={cn(
          TYPE.caption,
          'flex w-fit max-w-full min-w-[min(16em,100%)] flex-col gap-0.5 font-poem text-text outline-hidden after:absolute after:inset-0 focus-visible:after:ring-1 focus-visible:after:ring-text sm:text-body'
        )}
      >
        {verse.parts.map((part, partIndex) => (
          <span
            // oxlint-disable-next-line react/no-array-index-key -- parts keep their order within the stored row and can repeat
            key={`${partIndex}|${part}`}
            lang={locale}
            className={cn(
              staggered && (partIndex === 0 ? 'text-start lg:pe-12' : 'text-end lg:ps-12'),
              halves &&
                !staggered &&
                (partIndex === 0 ? 'text-start lg:pe-12' : 'ps-6 md:ps-0 md:text-end lg:ps-12')
            )}
          >
            {part}
          </span>
        ))}
      </a>
      <div className="flex items-center justify-between gap-4">
        <p className={cn(TYPE.micro, 'min-w-0 truncate text-text-muted')}>{verse.poet.name}</p>
        <button
          type="button"
          data-copy-verse={verseCopyText(verse, locale)}
          data-copied-label={text.verseCopied}
          aria-label={text.copyVerse}
          title={text.copyVerse}
          className={cn(
            iconButtonVariants(),
            'group relative z-10 -me-2.5 group-hover/card:text-text-muted'
          )}
        >
          <Copy
            aria-hidden="true"
            strokeWidth={ICON_STROKE_WIDTH}
            className="size-(--icon-sm) transition-opacity duration-300 group-data-copied:opacity-0 group-data-copied:duration-0"
          />
          <Check
            aria-hidden="true"
            strokeWidth={ICON_STROKE_WIDTH}
            className="absolute size-(--icon-sm) text-highlight opacity-0 group-data-copied:animate-copy-check motion-reduce:group-data-copied:animate-none motion-reduce:group-data-copied:opacity-100"
          />
        </button>
      </div>
    </li>
  );
}
