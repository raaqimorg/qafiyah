import { SITE_URL } from '@/env';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import {
  type Breadcrumb,
  buildBreadcrumbList,
  type BreadcrumbListDoc,
} from '@/lib/seo/json-ld/breadcrumb-list';
import { collectionPageNode, type CollectionPageDoc } from '@/lib/seo/json-ld/collection-page';
import { buildItemList } from '@/lib/seo/json-ld/item-list';
import { buildThingRef, type CollectionPageRef } from '@/lib/seo/json-ld/thing-ref';
import { websiteRef } from '@/lib/seo/json-ld/website';
import { sanitizeMetaText, withBrand, withPageNumber } from '@/lib/seo/meta-text';
import { wordEndingsUrl, wordEndingUrl } from '@/lib/urls';
import { DEFAULT_LOCALE } from '@qafiyah/config';

import type { WordEnding, WordEndingSummary, WordEndingWord } from '@/lib/api/schema-types';
import type { Locale } from '@qafiyah/config';

const DESCRIPTION_WORD_COUNT = 5;

export type WordEndingsSeo = {
  readonly title: string;
  readonly description: string;
  readonly jsonLd: readonly [CollectionPageDoc<CollectionPageRef>, BreadcrumbListDoc];
};

export type WordEndingSeo = WordEndingsSeo & { readonly crumbItems: readonly Breadcrumb[] };

type LabeledWordEnding = Pick<WordEndingSummary, 'ending' | 'translation'>;

const translatedLabel = (wordEnding: LabeledWordEnding): string | undefined =>
  wordEnding.translation?.label ?? undefined;

export function longerEndingsInLocale<T extends LabeledWordEnding>(
  longer: readonly T[],
  locale: Locale
): readonly T[] {
  return longer.filter(
    (wordEnding) => locale === DEFAULT_LOCALE || (wordEnding.translation ?? null) !== null
  );
}

export function wordEndingLabel(wordEnding: LabeledWordEnding, locale: Locale): string {
  return messagesFor(locale).wordEndings.label(wordEnding.ending, translatedLabel(wordEnding));
}

export function wordEndingHeading(wordEnding: LabeledWordEnding, locale: Locale): string {
  return messagesFor(locale).wordEndings.heading(wordEnding.ending, translatedLabel(wordEnding));
}

function leadCrumbs(locale: Locale): readonly Breadcrumb[] {
  const messages = messagesFor(locale);
  return [
    { name: messages.siteName, path: pathForLocale(locale, '/') },
    { name: messages.layout.nav.words, path: pathForLocale(locale, wordEndingsUrl()) },
  ];
}

const wordEndingJsonLdRefs = (
  wordEndings: readonly (LabeledWordEnding & Pick<WordEndingSummary, 'slug'>)[],
  locale: Locale
): readonly CollectionPageRef[] =>
  wordEndings.map((wordEnding) =>
    buildThingRef({
      '@type': 'CollectionPage',
      name: wordEndingHeading(wordEnding, locale),
      url: `${SITE_URL}${pathForLocale(locale, wordEndingUrl(wordEnding.slug))}`,
    })
  );

export function buildWordEndingsIndexSeo(
  wordEndings: readonly WordEndingSummary[],
  locale: Locale
): WordEndingsSeo {
  const messages = messagesFor(locale);
  const text = messages.wordEndings;
  return {
    title: withBrand(text.indexHeading, messages.siteName),
    description: text.indexDescription,
    jsonLd: [
      collectionPageNode({
        name: text.indexHeading,
        url: `${SITE_URL}${pathForLocale(locale, wordEndingsUrl())}`,
        description: text.indexDescription,
        isPartOf: websiteRef(),
        mainEntity: buildItemList(wordEndingJsonLdRefs(wordEndings, locale)),
      }),
      buildBreadcrumbList(leadCrumbs(locale)),
    ],
  };
}

export function buildWordEndingSeo(input: {
  readonly wordEnding: WordEnding;
  readonly words: readonly WordEndingWord[];
  readonly cursor: string | undefined;
  readonly pageNumber?: number | undefined;
  readonly locale: Locale;
}): WordEndingSeo {
  const { wordEnding, words, cursor, pageNumber = 1, locale } = input;
  const messages = messagesFor(locale);
  const heading = wordEndingHeading(wordEnding, locale);
  const count = messages.count('words', wordEnding.wordCount);
  const firstWords = words
    .slice(0, DESCRIPTION_WORD_COUNT)
    .map((word) => sanitizeMetaText(word.word));
  const crumbItems: readonly Breadcrumb[] = [
    ...leadCrumbs(locale),
    ...[...wordEnding.shorter, wordEnding].map((step) => ({
      name: step.ending,
      path: pathForLocale(locale, wordEndingUrl(step.slug)),
    })),
  ];
  return {
    title: withBrand(withPageNumber(heading, pageNumber, messages), messages.siteName),
    description: messages.wordEndings.description(heading, count, firstWords),
    crumbItems,
    jsonLd: [
      collectionPageNode({
        name: heading,
        url: `${SITE_URL}${pathForLocale(locale, wordEndingUrl(wordEnding.slug, cursor, pageNumber))}`,
        description: `${heading} (${count})`,
        isPartOf: websiteRef(),
        mainEntity: buildItemList(
          wordEndingJsonLdRefs(longerEndingsInLocale(wordEnding.longer, locale), locale)
        ),
      }),
      buildBreadcrumbList(crumbItems),
    ],
  };
}
