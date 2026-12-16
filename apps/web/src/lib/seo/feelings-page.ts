import { SITE_URL } from '@/lib/constants/config';
import { localized, messagesFor } from '@/lib/i18n/page';
import {
  type BreadcrumbItem,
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
import { sanitizeMetaText, withBrand } from '@/lib/seo/meta-text';
import { feelingUrl, poemUrl } from '@/lib/urls';

import type { Feeling } from '@/lib/feelings/feeling-tree';
import type { FeelingVerseRow } from '@/lib/server/feelings';
import type { Locale } from '@qafiyah/config';

type FeelingSummary = Pick<Feeling, 'slug' | 'name' | 'verseCount'>;

export type FeelingsSeo<T> = {
  readonly title: string;
  readonly description: string;
  readonly jsonLd: readonly [CollectionPageDoc<T>, BreadcrumbListDoc];
};

function leadCrumbs(locale: Locale): readonly BreadcrumbItem[] {
  const messages = messagesFor(locale);
  return [
    { name: messages.siteName, path: localized(locale, '/') },
    { name: messages.chrome.nav.feelings, path: localized(locale, feelingUrl()) },
  ];
}

export function buildFeelingsIndexSeo(
  feelings: readonly FeelingSummary[],
  locale: Locale
): FeelingsSeo<CollectionRef> {
  const messages = messagesFor(locale);
  const text = messages.feelings;
  const collectionJsonLd = collectionPageNode({
    name: text.tree,
    url: `${SITE_URL}${localized(locale, feelingUrl())}`,
    description: text.indexJsonLdDescription,
    isPartOf: websiteRef(),
    mainEntity: buildItemList(
      feelings.map((feeling) =>
        buildThingRef({
          '@type': 'Collection',
          name: feeling.name,
          url: `${SITE_URL}${localized(locale, feelingUrl(feeling.slug))}`,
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

function knownPoetNames(verses: readonly FeelingVerseRow[], count: number): readonly string[] {
  const names = verses
    .filter((verse) => !verse.poet.isAnonymous)
    .map((verse) => sanitizeMetaText(verse.poet.name));
  return [...new Set(names)].slice(0, count);
}

function uniquePoems(verses: readonly FeelingVerseRow[]): readonly FeelingVerseRow['poem'][] {
  const bySlug = new Map(verses.map((verse) => [verse.poem.slug, verse.poem]));
  return [...bySlug.values()];
}

export function buildFeelingSeo(input: {
  readonly feeling: FeelingSummary;
  readonly parents: readonly FeelingSummary[];
  readonly verses: readonly FeelingVerseRow[];
  readonly cursor: string | undefined;
  readonly locale: Locale;
}): FeelingsSeo<CreativeWorkRef> {
  const { feeling, parents, verses, cursor, locale } = input;
  const messages = messagesFor(locale);
  const text = messages.feelings;
  const lead = text.heading(feeling.name);
  const count = messages.count('verses', feeling.verseCount);

  const collectionJsonLd = collectionPageNode({
    name: lead,
    url: `${SITE_URL}${localized(locale, feelingUrl(feeling.slug, cursor))}`,
    description: `${lead} (${count})`,
    isPartOf: websiteRef(),
    mainEntity: buildItemList(
      uniquePoems(verses).map((poem) =>
        buildThingRef({
          '@type': 'CreativeWork',
          name: poem.title,
          url: `${SITE_URL}${localized(locale, poemUrl(poem.slug))}`,
        })
      )
    ),
  });

  const crumbItems: readonly BreadcrumbItem[] = [
    ...leadCrumbs(locale),
    ...[...parents, feeling].map((step) => ({
      name: step.name,
      path: localized(locale, feelingUrl(step.slug)),
    })),
  ];

  return {
    title: withBrand(lead, messages.siteName),
    description: text.description(feeling.name, count, knownPoetNames(verses, 2)),
    jsonLd: [collectionJsonLd, buildBreadcrumbList(crumbItems)],
  };
}
