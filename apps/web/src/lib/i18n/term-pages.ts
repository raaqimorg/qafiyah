import {
  derivePagination,
  readCursor,
  reachedFirstPage,
  type PaginationView,
} from '@/lib/pagination';
import { localesWith, translationCounts } from '@/lib/server/translations/alternates';
import { translatedPoems, type TranslatedPoemsPage } from '@/lib/server/translations/poems';
import {
  translatedTerm,
  translatedTerms,
  type TranslatedTerm,
} from '@/lib/server/translations/terms';
import { isCanonical, taxonomyIndexUrl, taxonomyUrl, type TaxonomySection } from '@/lib/urls';

import { localeHead, type LocaleHead } from './locale-head';
import { localePath, resolveLocale, type TranslatedLocale } from './locales';
import { MESSAGES } from './messages';

type Loaded<V> =
  | { readonly kind: 'not-found' }
  | { readonly kind: 'redirect'; readonly location: string }
  | { readonly kind: 'ok'; readonly view: V };

export type TermIndexView = {
  readonly locale: TranslatedLocale;
  readonly section: TaxonomySection;
  readonly head: LocaleHead;
  readonly terms: readonly TranslatedTerm[];
};

export type TermPageView = {
  readonly locale: TranslatedLocale;
  readonly section: TaxonomySection;
  readonly head: LocaleHead;
  readonly term: TranslatedTerm;
  readonly poems: TranslatedPoemsPage;
  readonly pagination: PaginationView;
};

const FILTER = {
  meters: 'meter',
  rhymes: 'rhyme',
  themes: 'theme',
  collections: 'collection',
} as const satisfies Readonly<Record<TaxonomySection, string>>;

export async function loadTermIndex(
  url: URL,
  param: string | undefined,
  section: TaxonomySection
): Promise<Loaded<TermIndexView>> {
  const locale = resolveLocale(param);
  if (locale === null) return { kind: 'not-found' };
  if (url.search !== '')
    return { kind: 'redirect', location: localePath(locale, taxonomyIndexUrl(section)) };
  const [counts, terms] = await Promise.all([
    translationCounts(),
    translatedTerms(locale, section),
  ]);
  if (terms.length === 0) return { kind: 'not-found' };
  const messages = MESSAGES[locale];
  const head = localeHead({
    locale,
    arabicPath: taxonomyIndexUrl(section),
    locales: localesWith(counts, section),
    title: messages.sections[section],
    description: messages.sectionDescriptions[section],
    crumbs: [{ name: messages.sections[section], arabicPath: taxonomyIndexUrl(section) }],
  });
  return { kind: 'ok', view: { locale, section, head, terms } };
}

export async function loadTermPage(
  url: URL,
  params: Readonly<Record<string, string | undefined>>,
  section: TaxonomySection
): Promise<Loaded<TermPageView>> {
  const locale = resolveLocale(params['locale']);
  const slug = params['slug'];
  if (locale === null || slug === undefined) return { kind: 'not-found' };
  const cursor = readCursor(url);
  const pagePath = taxonomyUrl(section, slug, cursor);
  if (!isCanonical(url, localePath(locale, pagePath))) {
    return { kind: 'redirect', location: localePath(locale, pagePath) };
  }
  const [term, poems] = await Promise.all([
    translatedTerm(locale, section, slug),
    translatedPoems(locale, { [FILTER[section]]: slug, cursor }),
  ]);
  if (term === null || poems === null || poems.data.length === 0) return { kind: 'not-found' };
  if (reachedFirstPage(cursor, poems)) {
    return { kind: 'redirect', location: localePath(locale, taxonomyUrl(section, slug)) };
  }
  const messages = MESSAGES[locale];
  const arabicPath = taxonomyUrl(section, term.slug);
  const head = localeHead({
    locale,
    arabicPath,
    arabicPagePath: pagePath,
    locales: term.locales,
    title: `${term.name} - ${messages.sections[section]}`,
    description:
      term.description ??
      messages.term.description(term.name, messages.sections[section], term.poemsCount),
    crumbs: [
      { name: messages.sections[section], arabicPath: taxonomyIndexUrl(section) },
      { name: term.name, arabicPath },
    ],
  });
  const pagination = derivePagination(poems, (next) =>
    localePath(locale, taxonomyUrl(section, slug, next))
  );
  return { kind: 'ok', view: { locale, section, head, term, poems, pagination } };
}
