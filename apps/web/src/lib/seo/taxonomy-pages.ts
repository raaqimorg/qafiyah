import { SITE_URL } from '@/env';
import { type BrowsableTaxonomy } from '@/lib/browsable-taxonomies';
import { buildAlternates, type Alternate } from '@/lib/i18n/alternates';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { derivePagination } from '@/lib/lists/pagination';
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
import { UNKNOWN_SLUG } from '@/lib/seo/known-term-name';
import { withBrand, withPageNumber } from '@/lib/seo/meta-text';
import { listPoems } from '@/lib/server/poems';
import { listPublishedLocales } from '@/lib/server/published-locales';
import { poemUrl, taxonomyIndexUrl, taxonomyUrl } from '@/lib/urls';

import { INDEX_PAGE_CONFIG, TERM_PAGE_CONFIG } from './taxonomy-page-config';

import type { CardListItem } from '@/components/card-list';
import type { PoemSummary, PoemSummaryPage, TermStats } from '@/lib/api/schema-types';
import type { Locale } from '@qafiyah/config';

function distinctPoetNames(poems: readonly PoemSummary[], count: number): readonly string[] {
  const seen = new Set<string>();
  for (const poem of poems) {
    if (poem.poet.isAnonymous) continue;
    seen.add(poem.poet.name);
    if (seen.size >= count) break;
  }
  return [...seen];
}

function firstAttributedPoem(poems: readonly PoemSummary[]) {
  const poem = poems.find((row) => !row.poet.isAnonymous);
  return poem ? { title: poem.title, poet: poem.poet.name } : undefined;
}

type LayoutView = {
  readonly title: string;
  readonly description: string;
  readonly canonical: string;
  readonly previousUrl?: string | undefined;
  readonly nextUrl?: string | undefined;
  readonly alternates: readonly Alternate[];
  readonly jsonLd: readonly [CollectionPageDoc<CreativeWorkRef | CollectionRef>, BreadcrumbListDoc];
  readonly crumbItems?: readonly Breadcrumb[] | undefined;
};

export type TaxonomyTermPoems = {
  readonly term: TermStats;
  readonly cursor: string | undefined;
  readonly page: PoemSummaryPage;
  readonly locales?: readonly string[] | undefined;
};

export async function findTaxonomyTerm(
  taxonomy: BrowsableTaxonomy,
  slug: string,
  cursor: string | undefined,
  locale: Locale
): Promise<TaxonomyTermPoems | null> {
  const config = TERM_PAGE_CONFIG[taxonomy];
  const [term, page, locales] = await Promise.all([
    config.findTerm(slug, locale),
    listPoems(config.filtersFor(slug), cursor, locale),
    listPublishedLocales(),
  ]);
  if (!(term && page)) return null;
  return { term, cursor, page, locales };
}

export function buildTaxonomyTermView(
  taxonomy: BrowsableTaxonomy,
  load: TaxonomyTermPoems,
  locale: Locale,
  pageNumber = 1
) {
  const config = TERM_PAGE_CONFIG[taxonomy];
  const messages = messagesFor(locale);
  const text = messages.taxonomies[taxonomy];
  const at = (path: string) => pathForLocale(locale, path);
  const { term, cursor, page } = load;
  const poems = page.data;
  const { slug, name } = term;
  const poemCountLabel = messages.count('poems', term.poemCount);

  const collectionJsonLd = collectionPageNode<CreativeWorkRef>({
    name: text.jsonLdName(name),
    url: `${SITE_URL}${at(taxonomyUrl(taxonomy, slug, cursor, pageNumber))}`,
    description: text.jsonLdDescriptionLead(name),
    isPartOf: websiteRef(),
    mainEntity: buildItemList(
      poems.map((poem) =>
        buildThingRef({
          '@type': 'CreativeWork',
          name: poem.title,
          url: `${SITE_URL}${at(poemUrl(poem.slug))}`,
        })
      )
    ),
  });

  const crumbItems: readonly Breadcrumb[] = [
    { name: messages.siteName, path: at('/') },
    { name: messages.layout.nav[taxonomy], path: at(taxonomyIndexUrl(taxonomy)) },
    { name, path: at(taxonomyUrl(taxonomy, slug)) },
  ];

  const pagination = derivePagination(page, pageNumber, (c, n) =>
    at(taxonomyUrl(taxonomy, slug, c, n))
  );

  const items: readonly CardListItem[] = poems.map((poem) => ({
    title: poem.title,
    subtitle: config.subtitle(poem),
    href: at(poemUrl(poem.slug)),
  }));

  const layout: LayoutView = {
    title: withBrand(withPageNumber(text.titleLead(name), pageNumber, messages), messages.siteName),
    description: text.description(
      name,
      poemCountLabel,
      distinctPoetNames(poems, 2),
      firstAttributedPoem(poems)
    ),
    canonical: at(taxonomyUrl(taxonomy, slug, cursor, pageNumber)),
    previousUrl: pagination.previousUrl,
    nextUrl: pagination.nextUrl,
    alternates: buildAlternates(
      taxonomyUrl(taxonomy, slug, cursor, pageNumber),
      load.locales ?? []
    ),
    jsonLd: [collectionJsonLd, buildBreadcrumbList(crumbItems)],
    crumbItems,
  };

  return {
    layout,
    body: {
      heading: text.heading(name, poemCountLabel),
      items,
      emptyText: text.emptyText,
      pagination,
    },
  };
}

export async function listTaxonomyTerms(
  taxonomy: BrowsableTaxonomy,
  locale: Locale
): Promise<readonly TermStats[]> {
  const config = INDEX_PAGE_CONFIG[taxonomy];
  const terms = await config.listTerms(locale);
  const predicate = config.filter;
  return predicate ? terms.filter((term) => predicate(term)) : terms;
}

export function buildTaxonomyIndexView(
  taxonomy: BrowsableTaxonomy,
  terms: readonly TermStats[],
  locales: readonly string[],
  locale: Locale
) {
  const config = INDEX_PAGE_CONFIG[taxonomy];
  const messages = messagesFor(locale);
  const text = messages.taxonomies[taxonomy];
  const at = (path: string) => pathForLocale(locale, path);
  const termCountLabel = messages.count(config.countNoun, terms.length);
  const known = terms.filter((term) => term.slug !== UNKNOWN_SLUG);

  const collectionJsonLd = collectionPageNode<CollectionRef>({
    name: text.indexJsonLdName,
    url: `${SITE_URL}${at(taxonomyIndexUrl(taxonomy))}`,
    description: text.indexJsonLdList(termCountLabel),
    isPartOf: websiteRef(),
    mainEntity: buildItemList(
      terms.map((term) =>
        buildThingRef({
          '@type': 'Collection',
          name: term.name,
          url: `${SITE_URL}${at(taxonomyUrl(taxonomy, term.slug))}`,
          description: text.indexJsonLdItem(term.name, messages.count('poems', term.poemCount)),
        })
      )
    ),
  });

  const crumbsJsonLd = buildBreadcrumbList([
    { name: messages.siteName, path: at('/') },
    { name: messages.layout.nav[taxonomy], path: at(taxonomyIndexUrl(taxonomy)) },
  ]);

  const items: readonly CardListItem[] = terms.map((term) => ({
    title: term.name,
    subtitle: messages.count('poems', term.poemCount),
    href: at(taxonomyUrl(taxonomy, term.slug)),
  }));

  const layout: LayoutView = {
    title: withBrand(text.indexTitle, messages.siteName),
    description: text.indexDescription(known, termCountLabel),
    canonical: at(taxonomyIndexUrl(taxonomy)),
    alternates: buildAlternates(taxonomyIndexUrl(taxonomy), locales),
    jsonLd: [collectionJsonLd, crumbsJsonLd],
  };

  return {
    layout,
    body: {
      heading: text.indexHeading(termCountLabel),
      items,
      emptyText: messages.errors.loadFailed,
      emptyVariant: 'error' as const,
    },
  };
}
