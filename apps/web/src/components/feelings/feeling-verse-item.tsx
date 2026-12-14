import { Check, Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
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
    <li
      className={cn(
        cardVariants({ variant: 'row', interactive: true }),
        'group/card relative gap-3 py-5'
      )}
    >
      <p className={cn(TYPE.micro, 'text-highlight')}>{verse.feeling.name}</p>
      <a
        href={localized(locale, poemUrl(verse.poem.slug, [jumpTerm(verse.parts)]))}
        className={cn(
          TYPE.caption,
          'flex w-fit max-w-full min-w-[min(16em,100%)] flex-col gap-0.5 font-poem text-verse text-text outline-hidden after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-text'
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
        <Button
          size="icon"
          variant="subtle"
          data-copy-verse={verseCopyText(verse, locale)}
          data-copied-label={text.verseCopied}
          aria-label={text.copyVerse}
          title={text.copyVerse}
          className="group relative z-10 -me-2.5 group-hover/card:text-text-muted"
        >
          <Icon
            icon={Copy}
            size="sm"
            className="transition-opacity duration-base group-data-copied:opacity-0 group-data-copied:duration-0"
          />
          <Icon
            icon={Check}
            size="sm"
            className="absolute text-highlight opacity-0 group-data-copied:animate-copy-check motion-reduce:group-data-copied:animate-none motion-reduce:group-data-copied:opacity-100"
          />
        </Button>
      </div>
    </li>
  );
}
