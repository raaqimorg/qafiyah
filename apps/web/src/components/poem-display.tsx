'use client';

import {
  Fragment,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  getPoemSelectionRange,
  firstSelectedVerse,
  lastSelectedVerse,
  shareButtonTop,
  rangeInside,
  selectedVerses,
} from '@/components/poem-copy';
import { PoemToolbar } from '@/components/poem-toolbar';
import { QuoteShareButton, ShareSheet, ShareTrigger } from '@/components/share';
import { textLinkVariants } from '@/components/ui/text-link';
import { stripTashkeel } from '@/lib/arabic';
import { SHARE_BUTTON_DELAY_MS, SHARE_QUOTE_MAX_LENGTH, SITE_URL } from '@/lib/constants/config';
import { formatPoemQuote, formatPoemText } from '@/lib/constants/copy';
import { HIGHLIGHT_MARK } from '@/lib/constants/design-tokens';
import { CLASSICAL_LAYOUT_POEM_TYPES, FREE_VERSE_POEM_TYPE } from '@/lib/constants/taxonomy-data';
import { buildHighlightRegex, highlightSegments, parseHighlightTerms } from '@/lib/highlight';
import { MessagesProvider, useMessages } from '@/lib/i18n/messages-context';
import { localized } from '@/lib/i18n/page';
import { halvesSpacing, POEM_SCALE } from '@/lib/poem-scale';
import { knownTermName } from '@/lib/seo/meta-text';
import { poetsUrl, poetUrl, taxonomyUrl } from '@/lib/urls';
import { cn } from '@/lib/utils';
import { LOCALES, type Locale } from '@qafiyah/config';

import type { Poem } from '@/lib/api/result-types';
import type { ClipboardEvent } from 'react';

const VERSE_GAP = 'gap-verse-gap sm:gap-verse-gap-wide';
const HEMISTICH_GAP = 'gap-halves-gap sm:gap-halves-gap-wide';

function useHighlightTerms(): readonly string[] {
  const [terms, setTerms] = useState<readonly string[]>([]);

  useEffect(() => {
    const parsed = parseHighlightTerms(window.location.hash);
    // oxlint-disable-next-line react/set-state-in-effect
    if (parsed.length > 0) setTerms(parsed);
  }, []);

  useEffect(() => {
    if (terms.length === 0) return;
    requestAnimationFrame(() => {
      const el = document.querySelector('[data-highlight]');
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    });
  }, [terms]);

  return terms;
}

function highlightVerse(text: string, regex: RegExp): ReactNode {
  const segments = highlightSegments(text, regex);
  if (segments.length === 1 && segments[0]?.highlighted !== true) return text;
  return (
    <>
      {segments.map((segment, index) => {
        const key = `${segment.text}-${index}`;
        return segment.highlighted ? (
          <mark key={key} data-highlight="" className={HIGHLIGHT_MARK}>
            {segment.text}
          </mark>
        ) : (
          <Fragment key={key}>{segment.text}</Fragment>
        );
      })}
    </>
  );
}

type PoemDisplayProps = {
  readonly title: string;
  readonly poet: Poem['poet'];
  readonly era: Poem['era'];
  readonly meter: Poem['meter'];
  readonly theme: Poem['theme'];
  readonly verses: Poem['verses'];
  readonly verseCount: Poem['verseCount'];
  readonly poemType: Poem['poemType'];
  readonly sharePath: string;
};

export function PoemDisplay({
  locale,
  ...props
}: PoemDisplayProps & { readonly locale?: Locale | undefined }) {
  return (
    <MessagesProvider locale={locale}>
      <PoemBody {...props} />
    </MessagesProvider>
  );
}

function PoemBody({
  title,
  poet,
  era,
  meter,
  theme,
  verses,
  verseCount,
  poemType,
  sharePath,
}: PoemDisplayProps) {
  const messages = useMessages();
  const titleId = useId();
  const columnRef = useRef<HTMLDivElement>(null);
  const quoteSheetRef = useRef<HTMLDialogElement>(null);
  const poemSheetRef = useRef<HTMLDialogElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [quote, setQuote] = useState<string | null>(null);
  const [quoteFont, setQuoteFont] = useState('');
  const [quoteTop, setQuoteTop] = useState<number | null>(null);
  const handleCopy = (event: ClipboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || columnRef.current === null) return;
    const container = event.currentTarget;
    const range = getPoemSelectionRange(container.ownerDocument.getSelection(), container);
    const text = range === null ? '' : selectedVerses(range, columnRef.current);
    if (text === '') return;
    event.clipboardData.setData(
      'text/plain',
      formatPoemQuote(text, `${poet.name}\n${SITE_URL}${sharePath}`)
    );
    event.preventDefault();
  };

  useEffect(() => {
    const column = columnRef.current;
    const wrapper = wrapperRef.current;
    if (column === null || wrapper === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const placeShareButton = () => {
      const selection = document.getSelection();
      const range =
        selection === null || selection.isCollapsed
          ? null
          : rangeInside(selection.getRangeAt(0), column);
      const text = range === null ? '' : selectedVerses(range, column);
      const first = range === null ? null : firstSelectedVerse(range, column);
      const last = range === null ? null : lastSelectedVerse(range, column);
      if (first === null || last === null || text === '' || text.length > SHARE_QUOTE_MAX_LENGTH) {
        setQuoteTop(null);
        return;
      }
      setQuote(text);
      setQuoteFont(getComputedStyle(column).fontFamily);
      const top = shareButtonTop(
        {
          top: first.getBoundingClientRect().top,
          bottom: last.getBoundingClientRect().bottom,
        },
        window.innerHeight
      );
      setQuoteTop(top - wrapper.getBoundingClientRect().top);
    };
    const placeShareButtonWhenSettled = () => {
      clearTimeout(timer);
      setQuoteTop(null);
      timer = setTimeout(placeShareButton, SHARE_BUTTON_DELAY_MS);
    };
    const resizeObserver = new ResizeObserver(placeShareButton);
    resizeObserver.observe(column);
    document.addEventListener('selectionchange', placeShareButtonWhenSettled);
    return () => {
      clearTimeout(timer);
      resizeObserver.disconnect();
      document.removeEventListener('selectionchange', placeShareButtonWhenSettled);
    };
  }, []);
  const isClassical = CLASSICAL_LAYOUT_POEM_TYPES.has(poemType.slug);
  const lineByLine =
    poemType.slug === FREE_VERSE_POEM_TYPE || verses.every((entry) => entry.length === 1);
  const [fontScale, setFontScale] = useState<number>(POEM_SCALE.font.initial);
  const [spacingScale, setSpacingScale] = useState<number>(POEM_SCALE.spacing.initial);
  const [showTashkeel, setShowTashkeel] = useState(true);
  const shownVerses = useMemo(
    () => (showTashkeel ? verses : verses.map((entry) => entry.map((part) => stripTashkeel(part)))),
    [verses, showTashkeel]
  );
  const highlightTerms = useHighlightTerms();
  const highlightRegex = useMemo(
    () =>
      buildHighlightRegex(
        showTashkeel ? highlightTerms : highlightTerms.map((term) => stripTashkeel(term))
      ),
    [highlightTerms, showTashkeel]
  );
  const columnStyle: CSSProperties &
    Record<'--poem-scale' | '--poem-spacing' | '--poem-halves-spacing', number> = {
    '--poem-scale': fontScale,
    '--poem-spacing': spacingScale,
    '--poem-halves-spacing': halvesSpacing(spacingScale),
  };
  const metaItems = [
    knownTermName(meter) === undefined
      ? undefined
      : {
          label: messages.poem.meterLabel,
          value: (
            <a
              href={localized(messages.locale, taxonomyUrl('meters', meter.slug))}
              className={textLinkVariants({ variant: 'quiet' })}
            >
              {meter.name}
            </a>
          ),
        },
    { label: messages.poem.lengthLabel, value: messages.count('verses', verseCount) },
    knownTermName(theme) === undefined
      ? undefined
      : {
          label: messages.poem.themeLabel,
          value: (
            <a
              href={localized(messages.locale, taxonomyUrl('themes', theme.slug))}
              className={textLinkVariants({ variant: 'quiet' })}
            >
              {theme.name}
            </a>
          ),
        },
  ].filter((item) => item !== undefined);
  return (
    <>
      <header className="flex w-full flex-col items-center justify-center gap-8 text-center xxs:gap-10">
        <div className="flex max-w-full flex-col gap-2">
          <h1 id={titleId} className="min-w-0 font-poem text-poem-title wrap-break-word text-text">
            {title}
          </h1>

          <p className="text-poem-byline text-text-muted">
            <a
              href={localized(messages.locale, poetUrl(poet.slug))}
              className={textLinkVariants({ variant: 'quiet' })}
            >
              {poet.name}
            </a>
            {knownTermName(era) !== undefined && (
              <>
                {' '}
                <a
                  href={localized(messages.locale, poetsUrl({ era: era.slug }))}
                  className={textLinkVariants({ variant: 'quiet' })}
                >
                  {`(${era.name})`}
                </a>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col items-center gap-3">
          <dl className="flex max-w-full flex-wrap items-center justify-center gap-x-8 gap-y-1 text-poem-meta text-text-subtle">
            {metaItems.map((item) => (
              <div key={item.label} className="wrap-break-word">
                <dt className="sr-only">{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>

          <PoemToolbar
            fontScale={fontScale}
            spacingScale={spacingScale}
            spacingMin={lineByLine ? POEM_SCALE.spacing.halvesMin : POEM_SCALE.spacing.min}
            showTashkeel={showTashkeel}
            copyText={`${formatPoemText(shownVerses, poet.name)}\n${SITE_URL}${sharePath}`}
            onFontScaleChange={setFontScale}
            onSpacingScaleChange={setSpacingScale}
            onToggleTashkeel={() => setShowTashkeel((shown) => !shown)}
          >
            <ShareTrigger onOpen={() => poemSheetRef.current?.showModal()} />
          </PoemToolbar>
        </div>
      </header>
      <ShareSheet
        ref={poemSheetRef}
        title={messages.share.poemTitle}
        body={formatPoemText(shownVerses.slice(0, 1), poet.name)}
        path={sharePath}
      />

      <div ref={wrapperRef} className="relative flex w-full flex-col items-center justify-between">
        <article
          aria-labelledby={titleId}
          className="flex w-full flex-col items-center p-6 md:p-8"
          onCopy={handleCopy}
        >
          <div
            ref={columnRef}
            className={cn(
              'flex w-full flex-col font-poem text-verse font-normal',
              lineByLine ? HEMISTICH_GAP : VERSE_GAP,
              isClassical ? 'w-fit max-w-full min-w-verse' : 'px-(--poem-gutter)'
            )}
            style={columnStyle}
          >
            {verses.map((entry, index) => {
              const halves = isClassical && entry.length === 2;
              return (
                <div
                  // oxlint-disable-next-line react/no-array-index-key -- rows keep their stored order and a refrain repeats the same text
                  key={`${index}|${entry.join('|')}`}
                  className={cn(
                    'flex w-full flex-col items-center justify-center text-center',
                    HEMISTICH_GAP,
                    isClassical && 'items-stretch'
                  )}
                >
                  {entry.map((part, partIndex) => {
                    const text = showTashkeel ? part : stripTashkeel(part);
                    return (
                      <p
                        // oxlint-disable-next-line react/no-array-index-key -- parts keep their order within the stored row and can repeat
                        key={`${partIndex}|${part}`}
                        style={{ fontSize: `${fontScale}em` }}
                        lang={messages.locale}
                        dir={LOCALES[messages.locale].dir}
                        className={cn(
                          halves && (partIndex === 0 ? 'text-start sm:pe-12' : 'text-end sm:ps-12')
                        )}
                      >
                        {highlightRegex ? highlightVerse(text, highlightRegex) : text}
                      </p>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </article>
        {quoteTop !== null && (
          <QuoteShareButton top={quoteTop} onShare={() => quoteSheetRef.current?.showModal()} />
        )}
        {quote !== null && (
          <ShareSheet
            ref={quoteSheetRef}
            title={messages.share.quoteTitle}
            body={formatPoemQuote(quote, poet.name)}
            path={sharePath}
            image={{ text: quote, poet: poet.name, font: quoteFont }}
          />
        )}
      </div>
    </>
  );
}
