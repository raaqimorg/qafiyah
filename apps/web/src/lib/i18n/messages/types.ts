import type { Broadening } from '@/components/search/broader-search';
import type { BrowsableTaxonomy } from '@/lib/browsable-taxonomies';
import type { Locale } from '@qafiyah/config';

type PoemMeta = {
  readonly title: string;
  readonly poet: string;
  readonly verseCount: number;
  readonly meter: string | undefined;
  readonly rhyme: string | undefined;
  readonly opening: string;
  readonly openingPart: string;
};

type ErrorMessages = {
  readonly unexpected: string;
  readonly loadFailed: string;
  readonly retry: string;
  readonly goHome: string;
  readonly supportPrefix: string;
};

type SearchMessages = {
  readonly search: string;
  readonly filtersTitle: string;
  readonly erasLabel: string;
  readonly metersLabel: string;
  readonly poemTypesLabel: string;
  readonly themesLabel: string;
  readonly collectionsLabel: string;
  readonly poetLabel: string;
  readonly poetSearchPlaceholder: string;
  readonly rhymesLabel: string;
  readonly allPlaceholder: string;
  readonly noFilteredResults: string;
  readonly unsupportedQueryError: string;
  readonly poemsSearchPlaceholder: string;
  readonly maxLengthErrorTemplate: string;
  readonly poemsSectionTitle: string;
  readonly poetsSectionTitle: string;
  readonly loadMorePoems: string;
  readonly exactLabel: string;
  readonly searching: string;
  readonly stillTrying: string;
};

type FeelingVerseMessages = {
  readonly copy: string;
  readonly copied: string;
};

type ToolbarMessages = {
  readonly label: string;
  readonly fontSizeDecrease: string;
  readonly fontSizeIncrease: string;
  readonly spacingDecrease: string;
  readonly spacingIncrease: string;
  readonly hideDiacritics: string;
  readonly copyPoem: string;
  readonly poemCopied: string;
  readonly copyFailed: string;
  readonly fontSizeStatus: string;
  readonly spacingStatus: string;
};

type ShareMessages = {
  readonly open: string;
  readonly close: string;
  readonly poemTitle: string;
  readonly poetTitle: string;
  readonly selectedVerses: string;
  readonly selectedVersesTitle: string;
  readonly x: string;
  readonly facebook: string;
  readonly whatsapp: string;
  readonly telegram: string;
  readonly image: string;
  readonly imageFile: string;
  readonly imageFailed: string;
};

type ShareNetworkMessages = {
  readonly x: string;
  readonly whatsapp: string;
  readonly facebook: string;
  readonly telegram: string;
  readonly image: string;
};

export type CountNoun =
  | 'eras'
  | 'poemTypes'
  | 'meters'
  | 'themes'
  | 'rhymes'
  | 'collections'
  | 'poems'
  | 'words'
  | 'verses'
  | 'poets'
  | 'letters'
  | 'requests'
  | 'results';

export type NavSection =
  | 'home'
  | 'poets'
  | 'eras'
  | 'feelings'
  | 'themes'
  | 'meters'
  | 'rhymes'
  | 'words'
  | 'collections';

export type LayoutMessages = {
  readonly skipToContent: string;
  readonly mainMenu: string;
  readonly homeLabel: string;
  readonly menu: string;
  readonly nav: Readonly<Record<NavSection, string>>;
  readonly breadcrumbs: string;
  readonly sponsorAside: string;
  readonly sponsorSpace: string;
  readonly sponsorLearnMore: string;
  readonly opensInNewTab: string;
  readonly account: string;
  readonly randomPoem: string;
  readonly pagination: string;
  readonly nextPage: string;
  readonly previousPage: string;
  readonly pageOf: (page: string, pageCount: string) => string;
  readonly clearAll: string;
  readonly searchIn: (label: string) => string;
  readonly noMatches: string;
  readonly clear: string;
  readonly randomPoemFailed: string;
  readonly footer: {
    readonly label: string;
    readonly more: string;
    readonly colorScheme: string;
    readonly colorSchemeSystem: string;
    readonly colorSchemeLight: string;
    readonly colorSchemeDark: string;
    readonly x: string;
    readonly telegram: string;
    readonly github: string;
    readonly about: string;
    readonly switchLanguage: string;
    readonly sponsorship: string;
    readonly developers: string;
    readonly privacy: string;
    readonly terms: string;
    readonly cookieSettings: string;
  };
  readonly consent: {
    readonly label: string;
    readonly text: string;
    readonly privacy: string;
    readonly accept: string;
    readonly decline: string;
  };
};

type PoetsMessages = {
  readonly indexTitle: string;
  readonly indexDescription: string;
  readonly indexListName: string;
  readonly indexListDescription: string;
  readonly headingEra: (era: string, count: string) => string;
  readonly headingSearch: (query: string, count: string) => string;
  readonly headingAll: (count: string) => string;
  readonly emptyFiltered: string;
  readonly empty: string;
  readonly poetTitle: (poet: string) => string;
  readonly descriptionLead: (poet: string) => string;
  readonly poetSummary: (era: string | undefined, poems: string) => string;
  readonly exampleTitles: (titles: readonly string[], isAll: boolean) => string;
  readonly jsonLdPoetDescription: (poet: string, poems: string) => string;
  readonly jsonLdPoemListName: (poet: string) => string;
  readonly jsonLdPoemDescription: (title: string, meter: string) => string;
  readonly showMore: string;
  readonly collapse: string;
  readonly searchByName: string;
  readonly clearSearch: string;
  readonly noMatchingPoems: string;
  readonly noPoems: string;
};

export type TermExample = { readonly title: string; readonly poet: string };
type IndexTerm = {
  readonly name: string;
  readonly slug: string;
  readonly poemCount: number;
};

export type TermPageMessages = {
  readonly titleLead: (name: string) => string;
  readonly description: (
    name: string,
    poemCountLabel: string,
    poets: readonly string[],
    example: TermExample | undefined
  ) => string;
  readonly jsonLdName: (name: string) => string;
  readonly jsonLdDescriptionLead: (name: string) => string;
  readonly heading: (name: string, poemCountLabel: string) => string;
  readonly emptyText: string;
  readonly indexTitle: string;
  readonly indexDescription: (terms: readonly IndexTerm[], termCountLabel: string) => string;
  readonly indexJsonLdName: string;
  readonly indexJsonLdList: (termCountLabel: string) => string;
  readonly indexJsonLdItem: (name: string, poemCountLabel: string) => string;
  readonly indexHeading: (termCountLabel: string) => string;
};

export type FeelingsMessages = {
  readonly wheel: string;
  readonly indexTitle: string;
  readonly indexDescription: string;
  readonly indexJsonLdDescription: string;
  readonly heading: (feeling: string) => string;
  readonly itemDescription: (feeling: string, verseCountLabel: string) => string;
  readonly description: (
    feeling: string,
    verseCountLabel: string,
    poets: readonly string[]
  ) => string;
};

export type WordEndingsMessages = {
  readonly indexTitle: string;
  readonly indexHeading: (letterCountLabel: string) => string;
  readonly indexDescription: string;
  readonly label: (wordEnding: string, translation: string | undefined) => string;
  readonly heading: (wordEnding: string, translation: string | undefined) => string;
  readonly description: (
    heading: string,
    wordCountLabel: string,
    firstWords: readonly string[]
  ) => string;
  readonly longerWordEndings: string;
};

export type SearchResultsMessages = {
  readonly noResultsFor: (query: string) => string;
  readonly pageTitle: (query: string) => string;
  readonly found: (resultCountLabel: string, isCapped: boolean) => string;
  readonly without: Readonly<Record<Broadening, string>>;
  readonly broaden: Readonly<Record<Broadening, string>>;
  readonly needsJavaScript: string;
  readonly browsePoets: string;
};

type PageText = { readonly title: string; readonly description: string };

export type PagesMessages = Readonly<
  Record<
    'about' | 'privacy' | 'terms' | 'developers' | 'sponsorship' | 'login' | 'account',
    PageText
  >
>;

export type AccountMessages = {
  readonly chooseMethod: string;
  readonly signInFailed: string;
  readonly signInEmailTaken: string;
  readonly continueWithGoogle: string;
  readonly continueWithGithub: string;
  readonly backHome: string;
  readonly signOut: string;
  readonly signOutEverywhere: string;
  readonly actionFailed: string;
  readonly apiKeysTitle: string;
  readonly hourlyUsage: (count: number, limit: number) => string;
  readonly planName: (slug: string) => string;
  readonly copyApiKeyNow: string;
  readonly copy: string;
  readonly copied: string;
  readonly noApiKeys: string;
  readonly revoke: string;
  readonly revokeApiKey: (prefix: string) => string;
  readonly revokeApiKeyTitle: (prefix: string) => string;
  readonly revokeWarning: string;
  readonly cancel: string;
  readonly newApiKeyLabel: string;
  readonly createApiKey: string;
  readonly howToUse: string;
  readonly howToUseLead: string;
  readonly fullDocs: string;
  readonly usageLimits: string;
};

export type Messages = {
  readonly locale: Locale;
  readonly layout: LayoutMessages;
  readonly poets: PoetsMessages;
  readonly taxonomies: Readonly<Record<BrowsableTaxonomy, TermPageMessages>>;
  readonly feelings: FeelingsMessages;
  readonly wordEndings: WordEndingsMessages;
  readonly searchResults: SearchResultsMessages;
  readonly pages: PagesMessages;
  readonly account: AccountMessages;
  readonly count: (noun: CountNoun, count: number) => string;
  readonly number: (value: number) => string;
  readonly pageNumber: (lead: string, page: number) => string;
  readonly errors: ErrorMessages;
  readonly search: SearchMessages;
  readonly feelingVerse: FeelingVerseMessages;
  readonly toolbar: ToolbarMessages;
  readonly share: ShareMessages;
  readonly shareNetworks: ShareNetworkMessages;
  readonly notFound: { readonly status: string; readonly message: string };
  readonly serverError: { readonly status: string; readonly message: string };
  readonly siteName: string;
  readonly tagline: string;
  readonly homeDescription: string;
  readonly poem: {
    readonly previousNextNav: string;
    readonly next: string;
    readonly noNext: string;
    readonly previous: string;
    readonly noPrevious: string;
    readonly variants: string;
    readonly related: string;
    readonly noRelated: string;
    readonly variantOf: string;
    readonly meterLabel: string;
    readonly rhymeLabel: string;
    readonly verseCountLabel: string;
    readonly themeLabel: string;
    readonly muallaqaTitle: (poet: string) => string;
    readonly listSeparator: string;
    readonly translatedBy: (name: string) => string;
    readonly machineTranslated: string;
    readonly readOriginal: string;
    readonly metaDescription: (meta: PoemMeta) => string;
  };
};
