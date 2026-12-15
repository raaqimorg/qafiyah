import { deriveAdjacentPoems, type AdjacentPoemsView } from '@/lib/adjacent-poems';
import { stripTashkeel } from '@/lib/arabic';
import { SITE_URL } from '@/lib/constants/config';
import { POEM_LANGUAGE, type SocialImage } from '@/lib/constants/site-meta';
import { buildAlternates, type Alternate } from '@/lib/i18n/alternates';
import { knownTranslatedLocales, localePath } from '@/lib/i18n/locales';
import { localized, messagesFor } from '@/lib/i18n/page';
import { cleanPoemTitle } from '@/lib/poem-title';
import {
  type BreadcrumbItem,
  buildBreadcrumbList,
  type BreadcrumbListDoc,
} from '@/lib/seo/json-ld/breadcrumb-list';
import { buildPoemArticle, type PoemArticleDoc } from '@/lib/seo/json-ld/poem-article';
import { buildThingRef } from '@/lib/seo/json-ld/thing-ref';
import { buildTranslatedPoem, type TranslatedPoemDoc } from '@/lib/seo/json-ld/translated-poem';
import { websiteRef } from '@/lib/seo/json-ld/website';
import {
  sanitizeMetaText,
  excerptAtWordBoundary,
  truncateMetaText,
  UNKNOWN_TERM_SLUG,
  withBrand,
} from '@/lib/seo/meta-text';
import { poetAvatarImage } from '@/lib/seo/social-images';
import { poemUrl, poetsUrl, poetUrl } from '@/lib/urls';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '@qafiyah/config';

import type { PoemSlug } from '@/lib/api/brands';
import type { Poem } from '@/lib/api/result-types';
import type { Messages } from '@/lib/i18n/messages/types';

const HEMISTICH_SEPARATOR = ' - ';
const VERSE_SEPARATOR = '\n';
const KEYWORD_SEPARATOR = ', ';
const TRAILING_PUNCTUATION = /[\s.:،,؛;!?؟…]+$/u;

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
  readonly crumbItems: readonly BreadcrumbItem[];
  readonly alternates: readonly Alternate[];
  readonly adjacentPoems: AdjacentPoemsView;
  readonly jsonLd: readonly [PoemArticleDoc | TranslatedPoemDoc, BreadcrumbListDoc];
};

function buildCrumbItems(poem: Poem, slug: string, messages: Messages): readonly BreadcrumbItem[] {
  const at = (path: string): string => localized(messages.locale, path);
  return [
    { name: messages.siteName, path: at('/') },
    { name: messages.chrome.nav.poets, path: at(poetsUrl()) },
    { name: poem.poet.name, path: at(poetUrl(poem.poet.slug)) },
    { name: cleanPoemTitle(poem.title), path: at(poemUrl(slug)) },
  ];
}

function known(term: { readonly slug: string; readonly name: string }): string | undefined {
  return term.slug === UNKNOWN_TERM_SLUG ? undefined : term.name;
}

function buildPoemText(poem: Poem): string {
  return poem.verses.map((verse) => verse.join(HEMISTICH_SEPARATOR)).join(VERSE_SEPARATOR);
}

function buildPoemKeywords(poem: Poem): string {
  const poetName = poem.poet.isAnonymous ? [] : [poem.poet.name];
  return [known(poem.theme), known(poem.meter), known(poem.rhyme), known(poem.era), ...poetName]
    .filter((term): term is string => term !== undefined)
    .map((term) => sanitizeMetaText(term))
    .filter((term) => term.length > 0)
    .join(KEYWORD_SEPARATOR);
}

function buildTranslatedJsonLd(
  poem: Poem,
  slug: string,
  pageUrl: string,
  description: string,
  crumbItems: readonly BreadcrumbItem[],
  locale: Locale
): readonly [TranslatedPoemDoc, BreadcrumbListDoc] {
  const article = buildTranslatedPoem({
    name: sanitizeMetaText(cleanPoemTitle(poem.title)),
    headline: sanitizeMetaText(`${cleanPoemTitle(poem.title)} - ${poem.poet.name}`),
    author: buildThingRef({
      '@type': 'Person',
      name: poem.poet.name,
      url: `${SITE_URL}${localized(locale, poetUrl(poem.poet.slug))}`,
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

function buildJsonLd(
  poem: Poem,
  pageUrl: string,
  description: string,
  crumbItems: readonly BreadcrumbItem[],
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
    inLanguage: POEM_LANGUAGE,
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

const TITLE_OPENING_LIMIT = 45;

function shortOpening(title: string): string {
  if (title.length <= TITLE_OPENING_LIMIT) return title;
  return `${excerptAtWordBoundary(title, TITLE_OPENING_LIMIT).replace(/[\s,;:.!?-]+$/, '')}…`;
}

export function buildPoemLayout(
  poem: Poem,
  slug: PoemSlug,
  translationLocales: readonly string[] = [],
  locale: Locale = DEFAULT_LOCALE
): PoemLayoutProps {
  const messages = messagesFor(locale);
  const displayTitle = cleanPoemTitle(poem.title);
  const poetName = poem.poet.name;
  const opening = stripTashkeel(poem.verses[0]?.[0] ?? '').replace(TRAILING_PUNCTUATION, '');
  const description = truncateMetaText(
    sanitizeMetaText(
      messages.poem.metaDescription({
        title: displayTitle,
        poet: poetName,
        verseCount: poem.verseCount,
        meter: known(poem.meter),
        rhyme: known(poem.rhyme),
        opening,
      })
    )
  );
  const titleOf = (lead: string) =>
    withBrand(`${lead} - ${sanitizeMetaText(poetName)}`, messages.siteName);
  const pageTitle = titleOf(sanitizeMetaText(displayTitle));
  const searchTitle =
    locale === DEFAULT_LOCALE ? pageTitle : titleOf(shortOpening(sanitizeMetaText(displayTitle)));
  const muallaqaTitle = muallaqaSearchTitle(slug, poetName, messages);
  const canonicalSlug = poem.recensionOf?.slug ?? slug;
  const canonical = localized(locale, poemUrl(canonicalSlug));
  const pageUrl = `${SITE_URL}${canonical}`;
  const crumbItems = buildCrumbItems(poem, canonicalSlug, messages);
  const adjacent = deriveAdjacentPoems(poem, locale);
  const adjacentPoems = {
    ...adjacent,
    prevTitle: adjacent.prevTitle === undefined ? undefined : cleanPoemTitle(adjacent.prevTitle),
    nextTitle: adjacent.nextTitle === undefined ? undefined : cleanPoemTitle(adjacent.nextTitle),
  };
  const locales = canonicalSlug === slug ? translationLocales : [];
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
    articleAuthor: localized(locale, poetUrl(poem.poet.slug)),
    articleSection: poem.era.name,
    crumbItems,
    alternates: buildAlternates(poemUrl(canonicalSlug), locales),
    adjacentPoems,
    jsonLd:
      locale === DEFAULT_LOCALE
        ? buildJsonLd(poem, pageUrl, description, crumbItems, translationUrls)
        : buildTranslatedJsonLd(poem, canonicalSlug, pageUrl, description, crumbItems, locale),
  };
}
