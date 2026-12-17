import { Check, Copy, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { SITE_URL } from '@/env';
import { cn } from '@/lib/class-names';
import { getVerseHighlightText } from '@/lib/feelings/verse-highlight-text';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { formatPoemText } from '@/lib/poems/poem-text';
import { poemUrl } from '@/lib/urls';
import { LOCALES } from '@qafiyah/config';

import type { FeelingVerse } from '@/lib/server/feelings';
import type { Locale } from '@qafiyah/config';

export function verseCopyText(
  verse: Pick<FeelingVerse, 'parts' | 'poet' | 'poem'>,
  locale: Locale
): string {
  return `${formatPoemText([verse.parts], verse.poet.name)}\n${SITE_URL}${pathForLocale(locale, poemUrl(verse.poem.slug))}`;
}

export function FeelingVerseCard({
  verse,
  locale,
}: {
  readonly verse: FeelingVerse;
  readonly locale: Locale;
}) {
  const messages = messagesFor(locale);
  const feelingVerseMessages = messages.feelingVerse;
  const hasTwoParts = verse.parts.length === 2;
  const isStaggered = hasTwoParts && LOCALES[locale].dir === 'rtl';
  return (
    <li
      className={cn(
        cardVariants({ variant: 'row', interactive: 'pointer' }),
        'group/card relative gap-3'
      )}
    >
      <p className="text-micro text-brand">{verse.feeling.name}</p>
      <a
        href={pathForLocale(locale, poemUrl(verse.poem.slug, [getVerseHighlightText(verse.parts)]))}
        className={cn(
          'stretched-link flex w-fit max-w-full min-w-verse flex-col gap-0.5 font-poem text-verse text-text'
        )}
      >
        {verse.parts.map((part, partIndex) => (
          <span
            // oxlint-disable-next-line react/no-array-index-key -- parts keep their order within the stored row and can repeat
            key={`${partIndex}|${part}`}
            lang={locale}
            className={cn(
              isStaggered && (partIndex === 0 ? 'text-start lg:pe-12' : 'text-end lg:ps-12'),
              hasTwoParts &&
                !isStaggered &&
                (partIndex === 0 ? 'text-start lg:pe-12' : 'ps-6 md:ps-0 md:text-end lg:ps-12')
            )}
          >
            {part}
          </span>
        ))}
      </a>
      <div className="flex items-center justify-between gap-4">
        <p className="truncate-ink min-w-0 text-micro text-text-muted">{verse.poet.name}</p>
        <Button
          size="icon"
          variant="subtle"
          data-copy={verseCopyText(verse, locale)}
          data-copied-label={feelingVerseMessages.verseCopied}
          data-failed-label={messages.toolbar.copyFailed}
          aria-label={feelingVerseMessages.copyVerse}
          className="group relative z-10 -me-2.5 group-hover/card:text-text-muted"
        >
          <Icon
            icon={Copy}
            className="transition-opacity duration-base group-data-copied:opacity-0 group-data-copied:duration-0 group-data-failed:opacity-0 group-data-failed:duration-0"
          />
          <Icon
            icon={Check}
            className="absolute text-brand opacity-0 group-data-copied:animate-copy-check motion-reduce:group-data-copied:animate-none motion-reduce:group-data-copied:opacity-100"
          />
          <Icon icon={X} className="absolute text-danger opacity-0 group-data-failed:opacity-100" />
        </Button>
      </div>
    </li>
  );
}
