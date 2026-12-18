'use client';

import { LIST_CARD_TITLE_CLASS } from '@/components/ui-extended/list-card';
import { Badge } from '@/components/ui/badge';
import { cardVariants } from '@/components/ui/card';
import { textLinkVariants } from '@/components/ui/text-link';
import { trackEvent } from '@/lib/analytics/track-event';
import { cn } from '@/lib/class-names';
import { pathForLocale } from '@/lib/i18n/locales';
import { useMessages } from '@/lib/i18n/messages-context';
import { cleanPoemTitle } from '@/lib/poems/poem-title';
import { highlightedWords } from '@/lib/search/highlighted-words';
import { knownTermName } from '@/lib/seo/known-term-name';
import { poemUrl, poetUrl } from '@/lib/urls';

import { HighlightedText } from './highlighted-text';

import type { PoemSearchResult, PoetSearchResult } from '@/lib/api/schema-types';

const POEM_CARD_CLASS = cn(
  cardVariants({ variant: 'row', interactive: 'pointer' }),
  'group overflow-hidden'
);

const POET_CARD_CLASS = cn(
  cardVariants({ variant: 'boxed', interactive: true }),
  'group flex flex-row items-center justify-between gap-2 overflow-hidden p-3'
);

function trackResult(contentType: 'poem' | 'poet', slug: string, position?: number) {
  trackEvent('select_content', {
    content_type: contentType,
    content_id: slug,
    ...(position === undefined ? {} : { position }),
  });
}

export function PoemCard({ result, position }: { result: PoemSearchResult; position: number }) {
  const { title, slug, snippet, poet, meter, era } = result;
  const { locale, number: formatNumber } = useMessages();
  const href = pathForLocale(locale, poemUrl(slug, highlightedWords(snippet)));
  const openPoem = () => trackResult('poem', slug, position);
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the title anchor is the accessible link; the card click is a pointer convenience
    <div
      className={POEM_CARD_CLASS}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a')) return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed) return;
        openPoem();
        window.location.assign(href);
      }}
    >
      <div className="flex h-full w-full flex-col gap-4">
        <div className="flex flex-row items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 rtl:gap-0.5">
            <a
              href={href}
              onClick={openPoem}
              className={cn(
                textLinkVariants({ variant: 'quiet' }),
                LIST_CARD_TITLE_CLASS,
                'min-h-0 text-body md:text-subheading'
              )}
            >
              {cleanPoemTitle(title)}
            </a>

            <a
              href={pathForLocale(locale, poetUrl(poet.slug))}
              onClick={() => trackResult('poet', poet.slug, position)}
              className={cn(
                textLinkVariants({ variant: 'quiet', tone: 'muted' }),
                'w-fit text-micro underline-offset-4 transition-colors md:text-caption pointer-coarse:before:-top-1.5 pointer-coarse:before:-bottom-4 rtl:pointer-coarse:before:-top-0.5'
              )}
            >
              {poet.name}
            </a>
          </div>
          <span
            aria-hidden="true"
            className="shrink-0 text-xxs text-text-subtle tabular-nums group-active:text-text-muted"
          >
            #{formatNumber(position)}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <HighlightedText
            className="font-poem text-heading wrap-anywhere text-text"
            text={snippet}
          />
          <div className="flex flex-wrap items-center justify-start gap-1 rtl:justify-end">
            {knownTermName(meter) !== undefined && <Badge>{meter.name}</Badge>}
            {knownTermName(era) !== undefined && <Badge>{era.name}</Badge>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PoetCard({ result }: { result: PoetSearchResult }) {
  const { name, slug, era } = result;
  const { locale } = useMessages();
  return (
    <a
      href={pathForLocale(locale, poetUrl(slug))}
      onClick={() => trackResult('poet', slug)}
      className={POET_CARD_CLASS}
    >
      <span className="flex-1 text-caption whitespace-nowrap text-text transition-colors group-hover:underline group-hover:underline-offset-4 md:text-body">
        {name}
      </span>

      {knownTermName(era) !== undefined && <Badge>{era.name}</Badge>}
    </a>
  );
}
