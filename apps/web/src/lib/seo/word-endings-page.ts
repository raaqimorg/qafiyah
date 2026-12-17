import { SITE_URL } from '@/env';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import {
  type BreadcrumbItem,
  buildBreadcrumbList,
  type BreadcrumbListDoc,
} from '@/lib/seo/json-ld/breadcrumb-list';
import { collectionPageNode, type CollectionPageDoc } from '@/lib/seo/json-ld/collection-page';
import { buildItemList } from '@/lib/seo/json-ld/item-list';
import { buildThingRef, type CollectionPageRef } from '@/lib/seo/json-ld/thing-ref';
import { websiteRef } from '@/lib/seo/json-ld/website';
import { sanitizeMetaText, withBrand } from '@/lib/seo/meta-text';
import { wordEndingsUrl, wordEndingUrl } from '@/lib/urls';
import { DEFAULT_LOCALE } from '@qafiyah/config';

import type { WordEnding, WordEndingSummary, WordEndingWordsPage } from '@/lib/server/word-endings';
import type { Locale } from '@qafiyah/config';

const FIRST_WORDS = 5;

export type WordEndingsSeo = {
  readonly title: string;
  readonly description: string;
  readonly jsonLd: readonly [CollectionPageDoc<CollectionPageRef>, BreadcrumbListDoc];
};

export type WordEndingSeo = WordEndingsSeo & { readonly crumbItems: readonly BreadcrumbItem[] };

type EndingText = Pick<WordEndingSummary, 'ending'> & {
  readonly translation?: { readonly label?: string | null | undefined } | null | undefined;
};

const translatedLabel = (row: EndingText): string | undefined =>
  row.translation?.label ?? undefined;

export function readableLonger<T extends EndingText>(
  longer: readonly T[],
  locale: Locale
): readonly T[] {
  return longer.filter((item) => locale === DEFAULT_LOCALE || (item.translation ?? null) !== null);
}

export function wordEndingLabel(row: EndingText, locale: Locale): string {
  return messagesFor(locale).wordEndings.label(row.ending, translatedLabel(row));
}

export function wordEndingHeading(row: EndingText, locale: Locale): string {
  return messagesFor(locale).wordEndings.heading(row.ending, translatedLabel(row));
}

function leadCrumbs(locale: Locale): readonly BreadcrumbItem[] {
  const messages = messagesFor(locale);
  return [
    { name: messages.siteName, path: pathForLocale(locale, '/') },
    { name: messages.layout.nav.words, path: pathForLocale(locale, wordEndingsUrl()) },
  ];
}

const endingRefs = (
  endings: readonly (EndingText & Pick<WordEndingSummary, 'slug'>)[],
  locale: Locale
): readonly CollectionPageRef[] =>
  endings.map((item) =>
    buildThingRef({
      '@type': 'CollectionPage',
      name: wordEndingHeading(item, locale),
      url: `${SITE_URL}${pathForLocale(locale, wordEndingUrl(item.slug))}`,
    })
  );

export function buildWordEndingsIndexSeo(
  endings: readonly WordEndingSummary[],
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
        mainEntity: buildItemList(endingRefs(endings, locale)),
      }),
      buildBreadcrumbList(leadCrumbs(locale)),
    ],
  };
}

export function buildWordEndingSeo(input: {
  readonly ending: WordEnding;
  readonly words: readonly WordEndingWordsPage['data'][number][];
  readonly cursor: string | undefined;
  readonly locale: Locale;
}): WordEndingSeo {
  const { ending, words, cursor, locale } = input;
  const messages = messagesFor(locale);
  const heading = wordEndingHeading(ending, locale);
  const count = messages.count('words', ending.wordCount);
  const firstWords = words.slice(0, FIRST_WORDS).map((word) => sanitizeMetaText(word.word));
  const crumbItems: readonly BreadcrumbItem[] = [
    ...leadCrumbs(locale),
    ...[...ending.shorter, ending].map((step) => ({
      name: step.ending,
      path: pathForLocale(locale, wordEndingUrl(step.slug)),
    })),
  ];
  return {
    title: withBrand(heading, messages.siteName),
    description: messages.wordEndings.description(heading, count, firstWords),
    crumbItems,
    jsonLd: [
      collectionPageNode({
        name: heading,
        url: `${SITE_URL}${pathForLocale(locale, wordEndingUrl(ending.slug, cursor))}`,
        description: `${heading} (${count})`,
        isPartOf: websiteRef(),
        mainEntity: buildItemList(endingRefs(readableLonger(ending.longer, locale), locale)),
      }),
      buildBreadcrumbList(crumbItems),
    ],
  };
}
