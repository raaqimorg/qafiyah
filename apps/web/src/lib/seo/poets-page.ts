import { SITE_URL } from '@/env';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { derivePagination, type PaginationView } from '@/lib/lists/pagination';
import { NO_POET_FILTERS, type PoetFilterSelection } from '@/lib/poets/poet-filters';
import {
  type Breadcrumb,
  buildBreadcrumbList,
  type BreadcrumbListDoc,
} from '@/lib/seo/json-ld/breadcrumb-list';
import { collectionPageNode, type CollectionPageDoc } from '@/lib/seo/json-ld/collection-page';
import { withContext } from '@/lib/seo/json-ld/document';
import { buildItemList } from '@/lib/seo/json-ld/item-list';
import { personNode, type PersonDoc } from '@/lib/seo/json-ld/person';
import { buildThingRef, type CreativeWorkRef, type PersonRef } from '@/lib/seo/json-ld/thing-ref';
import { websiteRef } from '@/lib/seo/json-ld/website';
import { knownTermName } from '@/lib/seo/known-term-name';
import {
  excerptAtWordBoundary,
  sanitizeMetaText,
  withBrand,
  withPageNumber,
} from '@/lib/seo/meta-text';
import { type SocialImage } from '@/lib/seo/site';
import { poetAvatarImage } from '@/lib/seo/social-images';
import { poemUrl, poetsUrl, poetUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import type { CardListItem } from '@/components/card-list';
import type {
  Poet,
  PoemSummary,
  PoemSummaryPage,
  PoetSummaryPage,
  TermStats,
} from '@/lib/api/schema-types';
import type { Messages } from '@/lib/i18n/messages/types';

const POET_DESCRIPTION_MAX_LENGTH = 160;
const BIOGRAPHY_COLLAPSE_MIN_LENGTH = 380;
const SUBTITLE_SEPARATOR = '·';

export type PoetsIndexView = {
  readonly title: string;
  readonly description: string;
  readonly isFiltered: boolean;
  readonly pagination: PaginationView;
  readonly collectionJsonLd: CollectionPageDoc<PersonRef>;
  readonly crumbItems: readonly Breadcrumb[];
  readonly crumbsJsonLd: BreadcrumbListDoc;
  readonly heading: string;
  readonly emptyText: string;
  readonly items: readonly CardListItem[];
};

export function buildPoetsIndexView(input: {
  readonly page: PoetSummaryPage;
  readonly cursor: string | undefined;
  readonly pageNumber?: number | undefined;
  readonly era: TermStats | undefined;
  readonly query: string | undefined;
  readonly eraSlug: string | undefined;
  readonly locale?: Locale | undefined;
}): PoetsIndexView {
  const { page, cursor, pageNumber = 1, era, query, eraSlug, locale = DEFAULT_LOCALE } = input;
  const messages = messagesFor(locale);
  const text = messages.poets;
  const at = (path: string): string => pathForLocale(locale, path);
  const poets = page.data;
  const isFiltered = Boolean(era ?? query);

  const pagination = derivePagination(page, pageNumber, (c, n) =>
    at(poetsUrl({ era: eraSlug, query, cursor: c, page: n }))
  );

  const poetsLabel = messages.count('poets', page.totalCount);

  let heading: string;
  if (era) {
    heading = text.headingEra(era.name, poetsLabel);
  } else if (query !== undefined && query !== '') {
    heading = text.headingSearch(query, poetsLabel);
  } else {
    heading = text.headingAll(poetsLabel);
  }

  const emptyText = isFiltered ? text.emptyFiltered : text.empty;

  const title = withBrand(withPageNumber(text.indexTitle, pageNumber, messages), messages.siteName);
  const description = text.indexDescription;

  const collectionJsonLd = collectionPageNode({
    name: text.indexListName,
    url: `${SITE_URL}${at(poetsUrl({ cursor, page: pageNumber }))}`,
    description: text.indexListDescription,
    isPartOf: websiteRef(),
    mainEntity: buildItemList(
      poets.map((poet) =>
        buildThingRef({
          '@type': 'Person',
          name: poet.name,
          url: `${SITE_URL}${at(poetUrl(poet.slug))}`,
        })
      )
    ),
  });

  const crumbItems: readonly Breadcrumb[] = [
    { name: messages.siteName, path: at('/') },
    { name: messages.layout.nav.poets, path: at(poetsUrl()) },
  ];
  const crumbsJsonLd = buildBreadcrumbList(crumbItems);

  const items: readonly CardListItem[] = poets.map((poet) => ({
    title: poet.name,
    subtitle: messages.count('poems', poet.poemCount),
    href: at(poetUrl(poet.slug)),
  }));

  return {
    title,
    description,
    isFiltered,
    pagination,
    collectionJsonLd,
    crumbItems,
    crumbsJsonLd,
    heading,
    emptyText,
    items,
  };
}

type BiographyView =
  | { readonly kind: 'full'; readonly text: string }
  | { readonly kind: 'collapsed'; readonly text: string };

export type PoetLayoutView = {
  readonly title: string;
  readonly description: string;
  readonly heading: string;
  readonly subtitle: string;
  readonly avatarUrl: string | undefined;
  readonly socialImage: SocialImage | undefined;
  readonly biography: BiographyView | undefined;
  readonly pagination: PaginationView;
  readonly personJsonLd: PersonDoc;
  readonly worksJsonLd: ReturnType<typeof buildWorksJsonLd>;
  readonly crumbItems: readonly Breadcrumb[];
  readonly crumbsJsonLd: BreadcrumbListDoc;
};

function buildBiographyView(text: string): BiographyView {
  return text.length <= BIOGRAPHY_COLLAPSE_MIN_LENGTH
    ? { kind: 'full', text }
    : { kind: 'collapsed', text };
}

function findAdditionalNickname(poet: Poet): string | undefined {
  const nickname = poet.nickname?.trim();
  if (nickname === undefined || nickname === '') return undefined;
  return poet.name.includes(nickname) ? undefined : nickname;
}

function buildWorksJsonLd(poet: Poet, listedPoems: readonly PoemSummary[], messages: Messages) {
  return withContext(
    buildItemList<CreativeWorkRef>(
      listedPoems.map((poem) =>
        buildThingRef({
          '@type': 'CreativeWork',
          name: poem.title,
          description: messages.poets.jsonLdPoemDescription(poem.title, poem.meter.name),
          url: `${SITE_URL}${pathForLocale(messages.locale, poemUrl(poem.slug))}`,
        })
      ),
      { name: messages.poets.jsonLdPoemListName(poet.name) }
    )
  );
}

function describePoetWithoutBiography(
  lead: string,
  summary: string,
  poemCount: number,
  poems: readonly PoemSummary[],
  messages: Messages
): string {
  const titles = poems.slice(0, 2).map((poem) => sanitizeMetaText(poem.title));
  const candidates = [titles, titles.slice(0, 1), []].map((shown) => {
    const samples = messages.poets.exampleTitles(shown, poemCount <= shown.length);
    return `${lead} ${summary}${samples}.`;
  });
  const fitting = candidates.find((text) => text.length <= POET_DESCRIPTION_MAX_LENGTH);
  return fitting ?? excerptAtWordBoundary(candidates.at(-1) ?? lead, POET_DESCRIPTION_MAX_LENGTH);
}

export function buildPoetLayout(input: {
  readonly poet: Poet;
  readonly page: PoemSummaryPage;
  readonly filters?: PoetFilterSelection | undefined;
  readonly pageNumber?: number | undefined;
  readonly locale?: Locale | undefined;
}): PoetLayoutView {
  const { poet, page, filters = NO_POET_FILTERS, pageNumber = 1, locale = DEFAULT_LOCALE } = input;
  const messages = messagesFor(locale);
  const text = messages.poets;
  const at = (path: string): string => pathForLocale(locale, path);
  const poems = page.data;
  const slug = poet.slug;
  const pagination = derivePagination(page, pageNumber, (c, n) =>
    at(poetUrl(slug, { ...filters, cursor: c, page: n }))
  );

  const poemCountLabel = messages.count('poems', poet.poemCount);

  const title = withBrand(
    withPageNumber(text.poetTitle(poet.name), pageNumber, messages),
    messages.siteName
  );
  const knownEra = knownTermName(poet.era);
  const subtitle = [poemCountLabel, knownEra, findAdditionalNickname(poet)]
    .filter((part): part is string => part !== undefined)
    .join(` ${SUBTITLE_SEPARATOR} `);
  const socialImage = poetAvatarImage(poet);
  const avatarUrl = socialImage?.url;
  const rawBiography = poet.biography?.trim();
  const biographyText =
    rawBiography === undefined || rawBiography === '' ? undefined : rawBiography;
  const biography = biographyText === undefined ? undefined : buildBiographyView(biographyText);
  const metaBiography = biographyText === undefined ? undefined : sanitizeMetaText(biographyText);
  const lead = text.descriptionLead(poet.name);
  const description =
    metaBiography === undefined
      ? describePoetWithoutBiography(
          lead,
          text.poetSummary(knownEra, poemCountLabel),
          poet.poemCount,
          poems,
          messages
        )
      : excerptAtWordBoundary(`${lead} ${metaBiography}`, POET_DESCRIPTION_MAX_LENGTH);

  const personJsonLd = personNode({
    name: poet.name,
    alternateName: findAdditionalNickname(poet),
    url: `${SITE_URL}${at(poetUrl(slug))}`,
    description: text.jsonLdPoetDescription(poet.name, poemCountLabel),
    image: avatarUrl,
    mainEntityOfPage: buildThingRef({
      '@type': 'CollectionPage',
      name: text.poetTitle(poet.name),
      url: `${SITE_URL}${at(poetUrl(slug))}`,
    }),
  });

  const listedPoems = poems.slice(0, 10);
  const worksJsonLd = buildWorksJsonLd(poet, listedPoems, messages);

  const crumbItems: readonly Breadcrumb[] = [
    { name: messages.siteName, path: at('/') },
    { name: messages.layout.nav.poets, path: at(poetsUrl()) },
    { name: poet.name, path: at(poetUrl(slug)) },
  ];
  const crumbsJsonLd = buildBreadcrumbList(crumbItems);

  return {
    title,
    description,
    heading: poet.name,
    subtitle,
    avatarUrl,
    socialImage,
    biography,
    pagination,
    personJsonLd,
    worksJsonLd,
    crumbItems,
    crumbsJsonLd,
  };
}

export function poemCards(
  poems: readonly Pick<PoemSummary, 'title' | 'slug' | 'meter'>[],
  locale: Locale = DEFAULT_LOCALE
): readonly CardListItem[] {
  return poems.map((poem) => ({
    title: poem.title,
    subtitle: poem.meter.name,
    href: pathForLocale(locale, poemUrl(poem.slug)),
  }));
}
