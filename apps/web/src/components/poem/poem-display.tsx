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
} from '@/components/poem/poem-copy';
import { PoemToolbar } from '@/components/poem/poem-toolbar';
import {
  openShareSheet,
  SelectedVersesShareButton,
  ShareSheet,
  ShareTrigger,
} from '@/components/share';
import { textLinkVariants } from '@/components/ui/text-link';
import { SITE_URL } from '@/env';
import { trackEvent } from '@/lib/analytics/track-event';
import { stripDiacritics } from '@/lib/arabic';
import { cn } from '@/lib/class-names';
import { pathForLocale } from '@/lib/i18n/locales';
import { MessagesProvider, useMessages } from '@/lib/i18n/messages-context';
import { buildHighlightRegex, highlightSegments, parseHighlightWords } from '@/lib/poems/highlight';
import { HURR_POEM_TYPE_SLUG, TWO_PART_POEM_TYPES } from '@/lib/poems/poem-layout';
import { POEM_SCALE } from '@/lib/poems/poem-scale';
import { formatSelectedVerses, formatPoemText } from '@/lib/poems/poem-text';
import { knownTermName } from '@/lib/seo/known-term-name';
import { poetUrl, taxonomyUrl } from '@/lib/urls';
import { HIGHLIGHT_MARK } from '@/styles/design-tokens';
import { LOCALES, type Locale } from '@qafiyah/config';

import type { Poem } from '@/lib/api/schema-types';
import type { ClipboardEvent } from 'react';

const SELECTED_VERSES_SHARE_MAX_LENGTH = 500;
const SHARE_BUTTON_DELAY_MILLISECONDS = 300;

const VERSE_GAP = 'gap-verse-gap sm:gap-verse-gap-wide';
const PART_GAP = 'gap-part-gap sm:gap-part-gap-wide';

function useHighlightWords(): readonly string[] {
  const [words, setWords] = useState<readonly string[]>([]);

  useEffect(() => {
    const parsed = parseHighlightWords(window.location.hash);
    // oxlint-disable-next-line react/set-state-in-effect
    if (parsed.length > 0) setWords(parsed);
  }, []);

  useEffect(() => {
    if (words.length === 0) return;
    requestAnimationFrame(() => {
      const el = document.querySelector('[data-highlight]');
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    });
  }, [words]);

  return words;
}

function highlightVerse(text: string, regex: RegExp): ReactNode {
  const segments = highlightSegments(text, regex);
  if (segments.length === 1 && segments[0]?.isHighlighted !== true) return text;
  return (
    <>
      {segments.map((segment, index) => {
        const key = `${segment.text}-${index}`;
        return segment.isHighlighted ? (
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
  readonly rhyme: Poem['rhyme'];
  readonly theme: Poem['theme'];
  readonly verses: Poem['verses'];
  readonly verseCount: Poem['verseCount'];
  readonly poemType: Poem['poemType'];
  readonly poemPath: string;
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
  rhyme,
  theme,
  verses,
  verseCount,
  poemType,
  poemPath,
}: PoemDisplayProps) {
  const messages = useMessages();
  const titleId = useId();
  const columnRef = useRef<HTMLDivElement>(null);
  const selectedVersesSheetRef = useRef<HTMLDialogElement>(null);
  const poemSheetRef = useRef<HTMLDialogElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [selectedVersesText, setSelectedVersesText] = useState<string | null>(null);
  const [selectedVersesFont, setSelectedVersesFont] = useState('');
  const [selectedVersesTop, setSelectedVersesTop] = useState<number | null>(null);
  const handleCopy = (event: ClipboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || columnRef.current === null) return;
    const container = event.currentTarget;
    const range = getPoemSelectionRange(container.ownerDocument.getSelection(), container);
    const text = range === null ? '' : selectedVerses(range, columnRef.current);
    if (text === '') return;
    trackEvent('copy_poem', { method: 'selection' });
    event.clipboardData.setData(
      'text/plain',
      formatSelectedVerses(text, `${poet.name}\n${SITE_URL}${poemPath}`)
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
      if (
        first === null ||
        last === null ||
        text === '' ||
        text.length > SELECTED_VERSES_SHARE_MAX_LENGTH
      ) {
        setSelectedVersesTop(null);
        return;
      }
      setSelectedVersesText(text);
      setSelectedVersesFont(getComputedStyle(column).fontFamily);
      const top = shareButtonTop(
        {
          top: first.getBoundingClientRect().top,
          bottom: last.getBoundingClientRect().bottom,
        },
        window.innerHeight
      );
      setSelectedVersesTop(top - wrapper.getBoundingClientRect().top);
    };
    const placeShareButtonWhenSettled = () => {
      clearTimeout(timer);
      setSelectedVersesTop(null);
      timer = setTimeout(placeShareButton, SHARE_BUTTON_DELAY_MILLISECONDS);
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
  const hasTwoPartVerses = TWO_PART_POEM_TYPES.has(poemType.slug);
  const isLineByLine =
    poemType.slug === HURR_POEM_TYPE_SLUG || verses.every((verse) => verse.length === 1);
  const [fontScale, setFontScale] = useState<number>(POEM_SCALE.font.initial);
  const [spacingScale, setSpacingScale] = useState<number>(POEM_SCALE.spacing.initial);
  const [areDiacriticsShown, setAreDiacriticsShown] = useState(true);
  const shownVerses = useMemo(
    () =>
      areDiacriticsShown
        ? verses
        : verses.map((verse) => verse.map((part) => stripDiacritics(part))),
    [verses, areDiacriticsShown]
  );
  const highlightWords = useHighlightWords();
  const highlightRegex = useMemo(
    () =>
      buildHighlightRegex(
        areDiacriticsShown ? highlightWords : highlightWords.map((word) => stripDiacritics(word))
      ),
    [highlightWords, areDiacriticsShown]
  );
  const columnStyle: CSSProperties & Record<'--poem-scale' | '--poem-spacing', number> = {
    '--poem-scale': fontScale,
    '--poem-spacing': spacingScale,
  };
  const metaItems = [
    knownTermName(meter) === undefined
      ? undefined
      : {
          label: messages.poem.meterLabel,
          value: (
            <a
              href={pathForLocale(messages.locale, taxonomyUrl('meters', meter.slug))}
              className={textLinkVariants({ variant: 'quiet' })}
            >
              {meter.name}
            </a>
          ),
        },
    knownTermName(rhyme) === undefined
      ? undefined
      : {
          label: messages.poem.rhymeLabel,
          value: (
            <a
              href={pathForLocale(messages.locale, taxonomyUrl('rhymes', rhyme.slug))}
              className={textLinkVariants({ variant: 'quiet' })}
            >
              {messages.poem.rhymeLink(rhyme.name)}
            </a>
          ),
        },
    { label: messages.poem.verseCountLabel, value: messages.count('verses', verseCount) },
    knownTermName(theme) === undefined
      ? undefined
      : {
          label: messages.poem.themeLabel,
          value: (
            <a
              href={pathForLocale(messages.locale, taxonomyUrl('themes', theme.slug))}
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
              href={pathForLocale(messages.locale, poetUrl(poet.slug))}
              className={textLinkVariants({ variant: 'quiet' })}
            >
              {poet.name}
            </a>
            {knownTermName(era) !== undefined && (
              <>
                {' '}
                <a
                  href={pathForLocale(messages.locale, taxonomyUrl('eras', era.slug))}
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
            areDiacriticsShown={areDiacriticsShown}
            copyText={`${formatPoemText(shownVerses, poet.name)}\n${SITE_URL}${poemPath}`}
            onFontScaleChange={setFontScale}
            onSpacingScaleChange={setSpacingScale}
            onToggleDiacritics={() => {
              trackEvent('setting_change', { setting: 'diacritics', value: !areDiacriticsShown });
              setAreDiacriticsShown((shown) => !shown);
            }}
          >
            <ShareTrigger onOpen={() => openShareSheet(poemSheetRef.current)} />
          </PoemToolbar>
        </div>
      </header>
      <ShareSheet
        ref={poemSheetRef}
        title={messages.share.poemTitle}
        text={formatPoemText(shownVerses.slice(0, 1), poet.name)}
        path={poemPath}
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
              isLineByLine ? PART_GAP : VERSE_GAP,
              hasTwoPartVerses ? 'w-fit max-w-full min-w-verse' : 'px-(--poem-gutter)'
            )}
            style={columnStyle}
          >
            {verses.map((verse, index) => {
              const hasTwoParts = hasTwoPartVerses && verse.length === 2;
              const flushStart = LOCALES[messages.locale].dir === 'ltr';
              return (
                <div
                  // oxlint-disable-next-line react/no-array-index-key -- rows keep their stored order and a refrain repeats the same text
                  key={`${index}|${verse.join('|')}`}
                  className={cn(
                    'flex w-full flex-col',
                    flushStart
                      ? 'items-stretch text-start'
                      : 'items-center justify-center text-center',
                    PART_GAP,
                    hasTwoPartVerses && 'items-stretch'
                  )}
                >
                  {verse.map((part, partIndex) => {
                    const text = areDiacriticsShown ? part : stripDiacritics(part);
                    return (
                      <p
                        // oxlint-disable-next-line react/no-array-index-key -- parts keep their order within the stored row and can repeat
                        key={`${partIndex}|${part}`}
                        style={{ fontSize: `${fontScale}em` }}
                        lang={messages.locale}
                        dir={LOCALES[messages.locale].dir}
                        className={cn(
                          flushStart
                            ? cn('-indent-6', hasTwoParts && partIndex === 1 ? 'ps-12' : 'ps-6')
                            : hasTwoParts &&
                                (partIndex === 0 ? 'text-start sm:pe-12' : 'text-end sm:ps-12')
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
        {selectedVersesTop !== null && (
          <SelectedVersesShareButton
            top={selectedVersesTop}
            onShare={() => openShareSheet(selectedVersesSheetRef.current)}
          />
        )}
        {selectedVersesText !== null && (
          <ShareSheet
            ref={selectedVersesSheetRef}
            title={messages.share.selectedVersesTitle}
            text={formatSelectedVerses(selectedVersesText, poet.name)}
            path={poemPath}
            image={{ text: selectedVersesText, poet: poet.name, font: selectedVersesFont }}
          />
        )}
      </div>
    </>
  );
}
