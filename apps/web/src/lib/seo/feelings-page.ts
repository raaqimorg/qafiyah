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
import {
  buildThingRef,
  type CollectionRef,
  type CreativeWorkRef,
} from '@/lib/seo/json-ld/thing-ref';
import { websiteRef } from '@/lib/seo/json-ld/website';
import { sanitizeMetaText, withBrand, withPageNumber } from '@/lib/seo/meta-text';
import { feelingsUrl, feelingUrl, poemUrl } from '@/lib/urls';

import type { FeelingVerse } from '@/lib/api/schema-types';
import type { FeelingNode } from '@/lib/feelings/feeling-tree';
import type { Locale } from '@qafiyah/config';

type FeelingSummary = Pick<FeelingNode, 'slug' | 'name' | 'verseCount'>;

export type FeelingsSeo<T> = {
  readonly title: string;
  readonly description: string;
  readonly jsonLd: readonly [CollectionPageDoc<T>, BreadcrumbListDoc];
};

function leadCrumbs(locale: Locale): readonly Breadcrumb[] {
  const messages = messagesFor(locale);
  return [
    { name: messages.siteName, path: pathForLocale(locale, '/') },
    { name: messages.layout.nav.feelings, path: pathForLocale(locale, feelingsUrl()) },
  ];
}

export function buildFeelingsIndexSeo(
  feelings: readonly FeelingSummary[],
  locale: Locale
): FeelingsSeo<CollectionRef> {
  const messages = messagesFor(locale);
  const text = messages.feelings;
  const collectionJsonLd = collectionPageNode({
    name: text.wheel,
    url: `${SITE_URL}${pathForLocale(locale, feelingsUrl())}`,
    description: text.indexJsonLdDescription,
    isPartOf: websiteRef(),
    mainEntity: buildItemList(
      feelings.map((feeling) =>
        buildThingRef({
          '@type': 'Collection',
          name: feeling.name,
          url: `${SITE_URL}${pathForLocale(locale, feelingUrl(feeling.slug))}`,
          description: text.itemDescription(
            feeling.name,
            messages.count('verses', feeling.verseCount)
          ),
        })
      )
    ),
  });
  return {
    title: withBrand(text.indexTitle, messages.siteName),
    description: text.indexDescription,
    jsonLd: [collectionJsonLd, buildBreadcrumbList(leadCrumbs(locale))],
  };
}

function knownPoetNames(verses: readonly FeelingVerse[], count: number): readonly string[] {
  const names = verses
    .filter((verse) => !verse.poet.isAnonymous)
    .map((verse) => sanitizeMetaText(verse.poet.name));
  return [...new Set(names)].slice(0, count);
}

function uniquePoems(verses: readonly FeelingVerse[]): readonly FeelingVerse['poem'][] {
  const bySlug = new Map(verses.map((verse) => [verse.poem.slug, verse.poem]));
  return [...bySlug.values()];
}

export function buildFeelingSeo(input: {
  readonly feeling: FeelingSummary;
  readonly parents: readonly FeelingSummary[];
  readonly verses: readonly FeelingVerse[];
  readonly cursor: string | undefined;
  readonly pageNumber?: number | undefined;
  readonly locale: Locale;
}): FeelingsSeo<CreativeWorkRef> {
  const { feeling, parents, verses, cursor, pageNumber = 1, locale } = input;
  const messages = messagesFor(locale);
  const text = messages.feelings;
  const lead = text.heading(feeling.name);
  const count = messages.count('verses', feeling.verseCount);

  const collectionJsonLd = collectionPageNode({
    name: lead,
    url: `${SITE_URL}${pathForLocale(locale, feelingUrl(feeling.slug, cursor, pageNumber))}`,
    description: `${lead} (${count})`,
    isPartOf: websiteRef(),
    mainEntity: buildItemList(
      uniquePoems(verses).map((poem) =>
        buildThingRef({
          '@type': 'CreativeWork',
          name: poem.title,
          url: `${SITE_URL}${pathForLocale(locale, poemUrl(poem.slug))}`,
        })
      )
    ),
  });

  const crumbItems: readonly Breadcrumb[] = [
    ...leadCrumbs(locale),
    ...[...parents, feeling].map((step) => ({
      name: step.name,
      path: pathForLocale(locale, feelingUrl(step.slug)),
    })),
  ];

  return {
    title: withBrand(withPageNumber(lead, pageNumber, messages), messages.siteName),
    description: text.description(feeling.name, count, knownPoetNames(verses, 2)),
    jsonLd: [collectionJsonLd, buildBreadcrumbList(crumbItems)],
  };
}
