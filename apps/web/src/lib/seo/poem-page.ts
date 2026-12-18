import { SITE_URL } from '@/env';
import { stripDiacritics } from '@/lib/arabic';
import { buildAlternates, type Alternate } from '@/lib/i18n/alternates';
import { knownTranslatedLocales, localePath, pathForLocale } from '@/lib/i18n/locales';
import { messagesFor } from '@/lib/i18n/messages';
import { cleanPoemTitle } from '@/lib/poems/poem-title';
import { derivePreviousNextPoems, type PreviousNextPoems } from '@/lib/poems/previous-next-poems';
import {
  type Breadcrumb,
  buildBreadcrumbList,
  type BreadcrumbListDoc,
} from '@/lib/seo/json-ld/breadcrumb-list';
import { buildPoemArticle, type PoemArticleDoc } from '@/lib/seo/json-ld/poem-article';
import { buildThingRef } from '@/lib/seo/json-ld/thing-ref';
import { buildTranslatedPoem, type TranslatedPoemDoc } from '@/lib/seo/json-ld/translated-poem';
import { websiteRef } from '@/lib/seo/json-ld/website';
import { knownTermName } from '@/lib/seo/known-term-name';
import {
  sanitizeMetaText,
  excerptWithEllipsis,
  truncateMetaText,
  withBrand,
} from '@/lib/seo/meta-text';
import { ORIGINAL_POEM_LOCALE, type SocialImage } from '@/lib/seo/site';
import { poetAvatarImage } from '@/lib/seo/social-images';
import { poemUrl, poetsUrl, poetUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '@qafiyah/config';

import type { PoemSlug } from '@/lib/api/brands';
import type { Poem } from '@/lib/api/schema-types';
import type { Messages } from '@/lib/i18n/messages/types';

const PART_SEPARATOR = ' - ';
const VERSE_SEPARATOR = '\n';
const JSON_LD_VERSE_LIMIT = 20;
const KEYWORD_SEPARATOR = ', ';
const TRAILING_PUNCTUATION_REGEX = /[\s.:،,؛;!?؟…]+$/u;

const MUALLAQA_SEARCH_TITLES: Readonly<Record<string, string>> = {
  rHUD: 'معلقة امرئ القيس',
  xjIC: 'معلقة طرفة بن العبد',
  gnNg: 'معلقة زهير بن أبي سلمى',
  DTyF: 'معلقة لبيد بن ربيعة',
  YksA: 'معلقة عمرو بن كلثوم',
  iaqM: 'معلقة عنترة بن شداد',
  xxWN: 'معلقة الحارث بن حلزة',
  JnuW: 'معلقة الأعشى',
  PDyA: 'معلقة النابغة الذبياني',
  oMec: 'معلقة عبيد بن الأبرص',
};

function muallaqaSearchTitle(
  slug: string,
  poetName: string,
  messages: Messages
): string | undefined {
  const arabic = MUALLAQA_SEARCH_TITLES[slug];
  if (arabic === undefined || messages.locale === DEFAULT_LOCALE) return arabic;
  return messages.poem.muallaqaTitle(sanitizeMetaText(poetName));
}

type PoemLayoutProps = {
  readonly title: string;
  readonly description: string;
  readonly canonical: string;
  readonly ogTitle: string;
  readonly ogDescription: string;
  readonly socialImage: SocialImage | undefined;
  readonly twitterTitle: string;
  readonly twitterDescription: string;
  readonly articleAuthor: string;
  readonly articleSection: string;
  readonly crumbItems: readonly Breadcrumb[];
  readonly alternates: readonly Alternate[];
  readonly previousNextPoems: PreviousNextPoems;
  readonly jsonLd: readonly [PoemArticleDoc | TranslatedPoemDoc, BreadcrumbListDoc];
};

function buildCrumbItems(poem: Poem, slug: string, messages: Messages): readonly Breadcrumb[] {
  const at = (path: string): string => pathForLocale(messages.locale, path);
  return [
    { name: messages.siteName, path: at('/') },
    { name: messages.layout.nav.poets, path: at(poetsUrl()) },
    { name: poem.poet.name, path: at(poetUrl(poem.poet.slug)) },
    { name: cleanPoemTitle(poem.title), path: at(poemUrl(slug)) },
  ];
}

function buildPoemText(poem: Poem): string {
  return poem.verses
    .slice(0, JSON_LD_VERSE_LIMIT)
    .map((verse) => verse.join(PART_SEPARATOR))
    .join(VERSE_SEPARATOR);
}

function buildPoemKeywords(poem: Poem): string {
  const poetName = poem.poet.isAnonymous ? [] : [poem.poet.name];
  return [
    knownTermName(poem.theme),
    knownTermName(poem.meter),
    knownTermName(poem.rhyme),
    knownTermName(poem.era),
    ...poetName,
  ]
    .filter((term): term is string => term !== undefined)
    .map((term) => sanitizeMetaText(term))
    .filter((term) => term.length > 0)
    .join(KEYWORD_SEPARATOR);
}

function buildTranslatedPoemJsonLd(
  poem: Poem,
  slug: string,
  pageUrl: string,
  description: string,
  crumbItems: readonly Breadcrumb[],
  locale: Locale
): readonly [TranslatedPoemDoc, BreadcrumbListDoc] {
  const article = buildTranslatedPoem({
    name: sanitizeMetaText(cleanPoemTitle(poem.title)),
    headline: sanitizeMetaText(`${cleanPoemTitle(poem.title)} - ${poem.poet.name}`),
    author: buildThingRef({
      '@type': 'Person',
      name: poem.poet.name,
      url: `${SITE_URL}${pathForLocale(locale, poetUrl(poem.poet.slug))}`,
    }),
    inLanguage: LOCALES[locale].htmlLang,
    url: pageUrl,
    originalUrl: `${SITE_URL}${poemUrl(slug)}`,
    translator: poem.translation?.translator ?? undefined,
    description,
    text: buildPoemText(poem),
  });
  return [article, buildBreadcrumbList(crumbItems)];
}

function buildPoemJsonLd(
  poem: Poem,
  pageUrl: string,
  description: string,
  crumbItems: readonly Breadcrumb[],
  translationUrls: readonly string[]
): readonly [PoemArticleDoc, BreadcrumbListDoc] {
  const poetHref = `${SITE_URL}${poetUrl(poem.poet.slug)}`;
  const eraHref = `${SITE_URL}${poetsUrl({ era: poem.era.slug })}`;
  const displayTitle = cleanPoemTitle(poem.title);
  const poetName = poem.poet.name;
  const article = buildPoemArticle({
    name: sanitizeMetaText(displayTitle),
    headline: sanitizeMetaText(`${displayTitle} - ${poetName}`),
    author: buildThingRef({ '@type': 'Person', name: poetName, url: poetHref }),
    inLanguage: ORIGINAL_POEM_LOCALE,
    url: pageUrl,
    isPartOf: [
      websiteRef(),
      buildThingRef({ '@type': 'Collection', name: poetName, url: poetHref }),
      buildThingRef({ '@type': 'Collection', name: poem.era.name, url: eraHref }),
    ],
    description,
    text: buildPoemText(poem),
    keywords: buildPoemKeywords(poem),
    translationUrls,
  });
  return [article, buildBreadcrumbList(crumbItems)];
}

const SEARCH_TITLE_MAX_LENGTH = 60;
const SEARCH_TITLE_LEAD_MIN_LENGTH = 24;

function budgetedSearchTitle(title: string, poet: string, siteName: string): string {
  const byline = ` - ${poet}`;
  const brandLength = withBrand('', siteName).length;
  const full = `${title}${byline}`;
  if (full.length + brandLength <= SEARCH_TITLE_MAX_LENGTH) return withBrand(full, siteName);
  if (full.length <= SEARCH_TITLE_MAX_LENGTH) return full;
  const leadMax = Math.max(SEARCH_TITLE_LEAD_MIN_LENGTH, SEARCH_TITLE_MAX_LENGTH - byline.length);
  return `${excerptWithEllipsis(title, leadMax)}${byline}`;
}

function openingParts(poem: Poem): string[] {
  return (poem.verses[0] ?? [])
    .map((part) => stripDiacritics(part).replace(TRAILING_PUNCTUATION_REGEX, ''))
    .filter((part) => part !== '');
}

export function buildPoemLayout(
  poem: Poem,
  slug: PoemSlug,
  publishedLocales: readonly string[] = [],
  locale: Locale = DEFAULT_LOCALE
): PoemLayoutProps {
  const messages = messagesFor(locale);
  const displayTitle = cleanPoemTitle(poem.title);
  const poetName = poem.poet.name;
  const opening = openingParts(poem);
  const description = truncateMetaText(
    sanitizeMetaText(
      messages.poem.metaDescription({
        title: displayTitle,
        poet: poetName,
        verseCount: poem.verseCount,
        meter: knownTermName(poem.meter),
        rhyme: knownTermName(poem.rhyme),
        opening: opening.join(PART_SEPARATOR),
        openingPart: opening[0] ?? '',
      })
    )
  );
  const titleOf = (lead: string) =>
    withBrand(`${lead} - ${sanitizeMetaText(poetName)}`, messages.siteName);
  const pageTitle = titleOf(sanitizeMetaText(displayTitle));
  const searchTitle =
    locale === DEFAULT_LOCALE
      ? pageTitle
      : budgetedSearchTitle(
          sanitizeMetaText(displayTitle),
          sanitizeMetaText(poetName),
          messages.siteName
        );
  const muallaqaTitle = muallaqaSearchTitle(slug, poetName, messages);
  const canonicalSlug = poem.variantOf?.slug ?? slug;
  const canonical = pathForLocale(locale, poemUrl(canonicalSlug));
  const pageUrl = `${SITE_URL}${canonical}`;
  const crumbItems = buildCrumbItems(poem, canonicalSlug, messages);
  const previousNext = derivePreviousNextPoems(poem, locale);
  const previousNextPoems = {
    ...previousNext,
    previousTitle:
      previousNext.previousTitle === undefined
        ? undefined
        : cleanPoemTitle(previousNext.previousTitle),
    nextTitle:
      previousNext.nextTitle === undefined ? undefined : cleanPoemTitle(previousNext.nextTitle),
  };
  const locales = canonicalSlug === slug ? publishedLocales : [];
  const translationUrls = knownTranslatedLocales(locales).map(
    (translated) => `${SITE_URL}${localePath(translated, poemUrl(canonicalSlug))}`
  );
  return {
    title: muallaqaTitle === undefined ? searchTitle : withBrand(muallaqaTitle, messages.siteName),
    description,
    canonical,
    ogTitle: pageTitle,
    ogDescription: description,
    socialImage: poetAvatarImage(poem.poet),
    twitterTitle: pageTitle,
    twitterDescription: description,
    articleAuthor: pathForLocale(locale, poetUrl(poem.poet.slug)),
    articleSection: poem.era.name,
    crumbItems,
    alternates: buildAlternates(poemUrl(canonicalSlug), locales),
    previousNextPoems,
    jsonLd:
      locale === DEFAULT_LOCALE
        ? buildPoemJsonLd(poem, pageUrl, description, crumbItems, translationUrls)
        : buildTranslatedPoemJsonLd(poem, canonicalSlug, pageUrl, description, crumbItems, locale),
  };
}
