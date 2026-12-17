import { SITE_URL } from '@/env';
import { type BrowsableTaxonomy } from '@/lib/browsable-taxonomies';
import { buildAlternates, type Alternate } from '@/lib/i18n/alternates';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { derivePagination } from '@/lib/lists/pagination';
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
import { UNKNOWN_TERM_SLUG, withBrand } from '@/lib/seo/meta-text';
import { listPoems, type PoemsList } from '@/lib/server/poems';
import { publishedLocales } from '@/lib/server/published-locales';
import { poemUrl, taxonomyIndexUrl, taxonomyUrl } from '@/lib/urls';

import {
  INDEX_PAGE_CONFIG,
  TERM_PAGE_CONFIG,
  type IndexTermData,
  type TermData,
} from './taxonomy-page-config';

import type { Ok } from '@/lib/server/types';
import type { Locale } from '@qafiyah/config';

type PoemRow = Ok<'/poems'>['data'][number];

function distinctPoetNames(poems: readonly PoemRow[], count: number): readonly string[] {
  const seen = new Set<string>();
  for (const poem of poems) {
    if (poem.poet.isAnonymous) continue;
    seen.add(poem.poet.name);
    if (seen.size >= count) break;
  }
  return [...seen];
}

function firstAttributedSample(poems: readonly PoemRow[]) {
  const poem = poems.find((row) => !row.poet.isAnonymous);
  return poem ? { title: poem.title, poet: poem.poet.name } : undefined;
}

type ListCardItem = { readonly title: string; readonly subtitle: string; readonly href: string };

type LayoutView = {
  readonly title: string;
  readonly description: string;
  readonly canonical: string;
  readonly previousUrl?: string | undefined;
  readonly nextUrl?: string | undefined;
  readonly alternates: readonly Alternate[];
  readonly jsonLd: readonly [CollectionPageDoc<CreativeWorkRef | CollectionRef>, BreadcrumbListDoc];
  readonly crumbItems?: readonly BreadcrumbItem[] | undefined;
};

export type TaxonomyTermLoad = {
  readonly term: TermData;
  readonly cursor: string | undefined;
  readonly page: PoemsList;
  readonly locales?: readonly string[] | undefined;
};

export async function loadTaxonomyTerm(
  section: BrowsableTaxonomy,
  slug: string,
  cursor: string | undefined,
  locale: Locale
): Promise<TaxonomyTermLoad | null> {
  const cfg = TERM_PAGE_CONFIG[section];
  const [term, page, locales] = await Promise.all([
    cfg.get(slug, locale),
    listPoems(cfg.makeFilters(slug), cursor, locale),
    publishedLocales(),
  ]);
  if (!(term && page)) return null;
  return { term, cursor, page, locales };
}

export function buildTaxonomyTermView(
  section: BrowsableTaxonomy,
  load: TaxonomyTermLoad,
  locale: Locale
) {
  const cfg = TERM_PAGE_CONFIG[section];
  const messages = messagesFor(locale);
  const text = messages.taxonomies[section];
  const at = (path: string) => pathForLocale(locale, path);
  const { term, cursor, page } = load;
  const poems = page.data;
  const { slug, name } = term;
  const poemCountLabel = messages.count('poems', term.poemCount);

  const collectionJsonLd = collectionPageNode<CreativeWorkRef>({
    name: text.jsonLdName(name),
    url: `${SITE_URL}${at(taxonomyUrl(section, slug, cursor))}`,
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

  const crumbItems: readonly BreadcrumbItem[] = [
    { name: messages.siteName, path: at('/') },
    { name: messages.layout.nav[section], path: at(taxonomyIndexUrl(section)) },
    { name, path: at(taxonomyUrl(section, slug)) },
  ];

  const pag = derivePagination(page, (c) => at(taxonomyUrl(section, slug, c)));

  const items: readonly ListCardItem[] = poems.map((poem) => ({
    title: poem.title,
    subtitle: cfg.secondary(poem),
    href: at(poemUrl(poem.slug)),
  }));

  const layout: LayoutView = {
    title: withBrand(text.titleLead(name), messages.siteName),
    description: text.description(
      name,
      poemCountLabel,
      distinctPoetNames(poems, 2),
      firstAttributedSample(poems)
    ),
    canonical: at(taxonomyUrl(section, slug, cursor)),
    previousUrl: pag.previousUrl,
    nextUrl: pag.nextUrl,
    alternates: buildAlternates(taxonomyUrl(section, slug, cursor), load.locales ?? []),
    jsonLd: [collectionJsonLd, buildBreadcrumbList(crumbItems)],
    crumbItems,
  };

  return {
    layout,
    body: {
      heading: text.heading(name, poemCountLabel),
      items,
      emptyText: text.emptyText,
      pagination: pag,
    },
  };
}

export async function loadTaxonomyIndex(
  section: BrowsableTaxonomy,
  locale: Locale
): Promise<readonly IndexTermData[]> {
  const cfg = INDEX_PAGE_CONFIG[section];
  const terms = await cfg.all(locale);
  const predicate = cfg.filter;
  return predicate ? terms.filter((term) => predicate(term)) : terms;
}

export function buildTaxonomyIndexView(
  section: BrowsableTaxonomy,
  terms: readonly IndexTermData[],
  locales: readonly string[],
  locale: Locale
) {
  const cfg = INDEX_PAGE_CONFIG[section];
  const messages = messagesFor(locale);
  const text = messages.taxonomies[section];
  const at = (path: string) => pathForLocale(locale, path);
  const termCountLabel = messages.count(cfg.countNoun, terms.length);
  const known = terms.filter((term) => term.slug !== UNKNOWN_TERM_SLUG);

  const collectionJsonLd = collectionPageNode<CollectionRef>({
    name: text.indexJsonLdName,
    url: `${SITE_URL}${at(taxonomyIndexUrl(section))}`,
    description: text.indexJsonLdList(termCountLabel),
    isPartOf: websiteRef(),
    mainEntity: buildItemList(
      terms.map((term) =>
        buildThingRef({
          '@type': 'Collection',
          name: term.name,
          url: `${SITE_URL}${at(taxonomyUrl(section, term.slug))}`,
          description: text.indexJsonLdItem(term.name, messages.count('poems', term.poemCount)),
        })
      )
    ),
  });

  const crumbsJsonLd = buildBreadcrumbList([
    { name: messages.siteName, path: at('/') },
    { name: messages.layout.nav[section], path: at(taxonomyIndexUrl(section)) },
  ]);

  const items: readonly ListCardItem[] = terms.map((term) => ({
    title: term.name,
    subtitle: messages.count('poems', term.poemCount),
    href: at(taxonomyUrl(section, term.slug)),
  }));

  const layout: LayoutView = {
    title: withBrand(text.indexTitle, messages.siteName),
    description: text.indexDescription(known, termCountLabel),
    canonical: at(taxonomyIndexUrl(section)),
    alternates: buildAlternates(taxonomyIndexUrl(section), locales),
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
