import { SITE_URL } from '@/env';
import { pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { derivePagination, type PaginationView } from '@/lib/lists/pagination';
import { NO_POET_FILTERS, type PoetFilterSelection } from '@/lib/poets/poet-filters';
import {
  type BreadcrumbItem,
  buildBreadcrumbList,
  type BreadcrumbListDoc,
} from '@/lib/seo/json-ld/breadcrumb-list';
import { collectionPageNode, type CollectionPageDoc } from '@/lib/seo/json-ld/collection-page';
import { withContext } from '@/lib/seo/json-ld/document';
import { buildItemList } from '@/lib/seo/json-ld/item-list';
import { personNode, type PersonDoc } from '@/lib/seo/json-ld/person';
import { buildThingRef, type CreativeWorkRef, type PersonRef } from '@/lib/seo/json-ld/thing-ref';
import { websiteRef } from '@/lib/seo/json-ld/website';
import {
  excerptAtWordBoundary,
  sanitizeMetaText,
  knownTermName,
  withBrand,
} from '@/lib/seo/meta-text';
import { type SocialImage } from '@/lib/seo/site';
import { poetAvatarImage } from '@/lib/seo/social-images';
import { poemUrl, poetsUrl, poetUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, type Locale } from '@qafiyah/config';

import type { Messages } from '@/lib/i18n/messages/types';
import type { PoemsList } from '@/lib/server/poems';
import type { Poet, PoetsList } from '@/lib/server/poets';
import type { Ok } from '@/lib/server/types';

type EraOption = Ok<'/eras'>['data'][number];
type PoemRow = Ok<'/poems'>['data'][number];

const POET_DESCRIPTION_TARGET_LENGTH = 160;
const BIOGRAPHY_COLLAPSE_FLOOR = 380;
const SUBTITLE_SEPARATOR = '·';

type ListCardItem = { readonly title: string; readonly subtitle: string; readonly href: string };

export type PoetsIndexView = {
  readonly title: string;
  readonly description: string;
  readonly isFiltered: boolean;
  readonly pag: PaginationView;
  readonly collectionJsonLd: CollectionPageDoc<PersonRef>;
  readonly crumbItems: readonly BreadcrumbItem[];
  readonly crumbsJsonLd: BreadcrumbListDoc;
  readonly heading: string;
  readonly emptyText: string;
  readonly items: readonly ListCardItem[];
};

export function buildPoetsIndexView(input: {
  readonly page: PoetsList;
  readonly cursor: string | undefined;
  readonly activeEra: EraOption | undefined;
  readonly queryFilter: string | undefined;
  readonly eraParam: string | undefined;
  readonly locale?: Locale | undefined;
}): PoetsIndexView {
  const { page, cursor, activeEra, queryFilter, eraParam, locale = DEFAULT_LOCALE } = input;
  const messages = messagesFor(locale);
  const text = messages.poets;
  const at = (path: string): string => pathForLocale(locale, path);
  const poets = page.data;
  const isFiltered = Boolean(activeEra ?? queryFilter);

  const pag = derivePagination(page, (c) =>
    at(poetsUrl({ era: eraParam, query: queryFilter, cursor: c }))
  );

  const poetsLabel = messages.count('poets', page.totalCount);

  let heading: string;
  if (activeEra) {
    heading = text.headingEra(activeEra.name, poetsLabel);
  } else if (queryFilter !== undefined && queryFilter !== '') {
    heading = text.headingSearch(queryFilter, poetsLabel);
  } else {
    heading = text.headingAll(poetsLabel);
  }

  const emptyText = isFiltered ? text.emptyFiltered : text.empty;

  const title = withBrand(text.indexTitle, messages.siteName);
  const description = text.indexDescription;

  const collectionJsonLd = collectionPageNode({
    name: text.indexListName,
    url: `${SITE_URL}${at(poetsUrl({ cursor }))}`,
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

  const crumbItems: readonly BreadcrumbItem[] = [
    { name: messages.siteName, path: at('/') },
    { name: messages.layout.nav.poets, path: at(poetsUrl()) },
  ];
  const crumbsJsonLd = buildBreadcrumbList(crumbItems);

  const items: readonly ListCardItem[] = poets.map((poet) => ({
    title: poet.name,
    subtitle: messages.count('poems', poet.poemCount),
    href: at(poetUrl(poet.slug)),
  }));

  return {
    title,
    description,
    isFiltered,
    pag,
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
  readonly pag: PaginationView;
  readonly personJsonLd: PersonDoc;
  readonly worksJsonLd: ReturnType<typeof buildWorksJsonLd>;
  readonly crumbItems: readonly BreadcrumbItem[];
  readonly crumbsJsonLd: BreadcrumbListDoc;
};

function buildBiographyView(text: string): BiographyView {
  return text.length <= BIOGRAPHY_COLLAPSE_FLOOR
    ? { kind: 'full', text }
    : { kind: 'collapsed', text };
}

function pickAdditiveNickname(poet: Poet): string | undefined {
  const nickname = poet.nickname?.trim();
  if (nickname === undefined || nickname === '') return undefined;
  return poet.name.includes(nickname) ? undefined : nickname;
}

function buildWorksJsonLd(poet: Poet, listedPoems: readonly PoemRow[], messages: Messages) {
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
  poems: readonly PoemRow[],
  messages: Messages
): string {
  const titles = poems.slice(0, 2).map((poem) => sanitizeMetaText(poem.title));
  const candidates = [titles, titles.slice(0, 1), []].map((shown) => {
    const samples = messages.poets.exampleTitles(shown, poemCount <= shown.length);
    return `${lead} ${summary}${samples}.`;
  });
  const fitting = candidates.find((text) => text.length <= POET_DESCRIPTION_TARGET_LENGTH);
  return (
    fitting ?? excerptAtWordBoundary(candidates.at(-1) ?? lead, POET_DESCRIPTION_TARGET_LENGTH)
  );
}

export function buildPoetLayout(input: {
  readonly poet: Poet;
  readonly page: PoemsList;
  readonly filters?: PoetFilterSelection | undefined;
  readonly locale?: Locale | undefined;
}): PoetLayoutView {
  const { poet, page, filters = NO_POET_FILTERS, locale = DEFAULT_LOCALE } = input;
  const messages = messagesFor(locale);
  const text = messages.poets;
  const at = (path: string): string => pathForLocale(locale, path);
  const poems = page.data;
  const slug = poet.slug;
  const pag = derivePagination(page, (c) => at(poetUrl(slug, { ...filters, cursor: c })));

  const poemCountLabel = messages.count('poems', poet.poemCount);

  const title = withBrand(text.poetTitle(poet.name), messages.siteName);
  const knownEra = knownTermName(poet.era);
  const subtitle = [poemCountLabel, knownEra, pickAdditiveNickname(poet)]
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
      : excerptAtWordBoundary(`${lead} ${metaBiography}`, POET_DESCRIPTION_TARGET_LENGTH);

  const personJsonLd = personNode({
    name: poet.name,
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

  const crumbItems: readonly BreadcrumbItem[] = [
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
    pag,
    personJsonLd,
    worksJsonLd,
    crumbItems,
    crumbsJsonLd,
  };
}

export function poetPoemItems(
  poems: readonly Pick<PoemRow, 'title' | 'slug' | 'meter'>[],
  locale: Locale = DEFAULT_LOCALE
): readonly ListCardItem[] {
  return poems.map((poem) => ({
    title: poem.title,
    subtitle: poem.meter.name,
    href: pathForLocale(locale, poemUrl(poem.slug)),
  }));
}
