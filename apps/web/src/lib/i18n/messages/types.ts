import type { Broadening } from '@/components/search/broader-search';
import type { Locale } from '@qafiyah/config';

type PoemMeta = {
  readonly title: string;
  readonly poet: string;
  readonly verseCount: number;
  readonly meter: string | undefined;
  readonly rhyme: string | undefined;
  readonly opening: string;
};

type ErrorMessages = {
  readonly unexpected: string;
  readonly loadFailed: string;
  readonly retry: string;
  readonly goHome: string;
  readonly supportPrefix: string;
};

type SearchMessages = {
  readonly currentHeaderTitle: string;
  readonly search: string;
  readonly filtersTitle: string;
  readonly erasLabel: string;
  readonly metersLabel: string;
  readonly poemTypesLabel: string;
  readonly themesLabel: string;
  readonly collectionsLabel: string;
  readonly rhymesLabel: string;
  readonly allPlaceholder: string;
  readonly noFilterResultsText: string;
  readonly arabicOnlyError: string;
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
  readonly copyVerse: string;
  readonly verseCopied: string;
};

type ToolbarMessages = {
  readonly label: string;
  readonly fontSizeDecrease: string;
  readonly fontSizeIncrease: string;
  readonly spacingDecrease: string;
  readonly spacingIncrease: string;
  readonly hideTashkeel: string;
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
  readonly quote: string;
  readonly quoteTitle: string;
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

export type CountKind =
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
  | 'feelings'
  | 'themes'
  | 'meters'
  | 'rhymes'
  | 'words'
  | 'collections';

export type Chrome = {
  readonly skipToContent: string;
  readonly mainMenu: string;
  readonly languages: Readonly<Record<Locale, string>>;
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
  readonly clearAll: string;
  readonly searchIn: (label: string) => string;
  readonly noMatches: string;
  readonly clear: string;
  readonly randomPoemFailed: string;
  readonly footer: {
    readonly label: string;
    readonly links: string;
    readonly theme: string;
    readonly themeSystem: string;
    readonly themeLight: string;
    readonly themeDark: string;
    readonly x: string;
    readonly telegram: string;
    readonly github: string;
    readonly about: string;
    readonly sponsorship: string;
    readonly developers: string;
    readonly privacy: string;
    readonly terms: string;
  };
};

type PoetsText = {
  readonly indexTitle: string;
  readonly indexDescription: string;
  readonly indexListName: string;
  readonly indexListDescription: string;
  readonly headingEra: (era: string, count: string) => string;
  readonly headingSearch: (query: string, count: string) => string;
  readonly headingAll: (count: string) => string;
  readonly emptyFiltered: string;
  readonly empty: string;
  readonly diwan: (poet: string) => string;
  readonly descriptionLead: (poet: string) => string;
  readonly summary: (era: string | undefined, poems: string) => string;
  readonly samples: (titles: readonly string[], all: boolean) => string;
  readonly personDescription: (poet: string, poems: string) => string;
  readonly worksName: (poet: string) => string;
  readonly workDescription: (title: string, meter: string) => string;
  readonly showMore: string;
  readonly collapse: string;
  readonly searchByName: string;
  readonly clearSearch: string;
  readonly noMatchingPoems: string;
  readonly noPoems: string;
};

export type TermSample = { readonly title: string; readonly poet: string };
type IndexTerm = {
  readonly name: string;
  readonly slug: string;
  readonly poemCount: number;
};

export type TermPageText = {
  readonly titleLead: (name: string) => string;
  readonly description: (
    name: string,
    poemsLabel: string,
    poets: readonly string[],
    sample: TermSample | undefined
  ) => string;
  readonly jsonLdName: (name: string) => string;
  readonly jsonLdDescLead: (name: string) => string;
  readonly heading: (name: string, poemsLabel: string) => string;
  readonly emptyText: string;
  readonly indexTitle: string;
  readonly indexDescription: (terms: readonly IndexTerm[], termsLabel: string) => string;
  readonly indexJsonLdName: string;
  readonly indexJsonLdList: (termsLabel: string) => string;
  readonly indexJsonLdItem: (name: string, poemsLabel: string) => string;
  readonly indexHeading: (termsLabel: string) => string;
};

export type FeelingsText = {
  readonly tree: string;
  readonly indexTitle: string;
  readonly indexDescription: string;
  readonly indexJsonLdDescription: string;
  readonly heading: (feeling: string) => string;
  readonly itemDescription: (feeling: string, versesLabel: string) => string;
  readonly description: (feeling: string, versesLabel: string, poets: readonly string[]) => string;
};

export type WordEndingsText = {
  readonly indexHeading: string;
  readonly indexDescription: string;
  readonly label: (ending: string, translated: string | undefined) => string;
  readonly heading: (ending: string, translated: string | undefined) => string;
  readonly description: (
    heading: string,
    wordsLabel: string,
    firstWords: readonly string[]
  ) => string;
  readonly longer: string;
};

export type SearchResultsText = {
  readonly noResultsFor: (query: string) => string;
  readonly pageTitle: (query: string) => string;
  readonly found: (resultsLabel: string, capped: boolean) => string;
  readonly without: Readonly<Record<Broadening, string>>;
  readonly broaden: Readonly<Record<Broadening, string>>;
  readonly needsJavaScript: string;
  readonly browsePoets: string;
};

type PageText = { readonly title: string; readonly description: string };

export type PagesText = Readonly<
  Record<
    'about' | 'privacy' | 'terms' | 'developers' | 'sponsorship' | 'login' | 'account',
    PageText
  >
>;

export type AccountText = {
  readonly chooseMethod: string;
  readonly signInFailed: string;
  readonly signInEmailTaken: string;
  readonly continueWithGoogle: string;
  readonly continueWithGithub: string;
  readonly backHome: string;
  readonly signOut: string;
  readonly signOutEverywhere: string;
  readonly actionFailed: string;
  readonly keysTitle: string;
  readonly usageThisHour: (used: number, requests: number) => string;
  readonly planName: (slug: string) => string;
  readonly copyKeyNow: string;
  readonly copy: string;
  readonly copied: string;
  readonly noKeys: string;
  readonly revoke: string;
  readonly revokeKey: (prefix: string) => string;
  readonly revokeTitle: (prefix: string) => string;
  readonly revokeWarning: string;
  readonly cancel: string;
  readonly newKeyLabel: string;
  readonly createKey: string;
  readonly howToUse: string;
  readonly howToUseLead: string;
  readonly fullDocs: string;
  readonly usageLimits: string;
};

export type TermSection = 'meters' | 'rhymes' | 'themes' | 'collections';

export type Messages = {
  readonly locale: Locale;
  readonly chrome: Chrome;
  readonly poets: PoetsText;
  readonly terms: Readonly<Record<TermSection, TermPageText>>;
  readonly feelings: FeelingsText;
  readonly wordEndings: WordEndingsText;
  readonly searchResults: SearchResultsText;
  readonly pages: PagesText;
  readonly account: AccountText;
  readonly count: (kind: CountKind, count: number) => string;
  readonly number: (value: number) => string;
  readonly errors: ErrorMessages;
  readonly search: SearchMessages;
  readonly feelingVerse: FeelingVerseMessages;
  readonly toolbar: ToolbarMessages;
  readonly share: ShareMessages;
  readonly shareNetworks: ShareNetworkMessages;
  readonly notFound: { readonly code: string; readonly message: string };
  readonly serverError: { readonly code: string; readonly message: string };
  readonly siteName: string;
  readonly tagline: string;
  readonly homeDescription: string;
  readonly poem: {
    readonly adjacentNav: string;
    readonly next: string;
    readonly noNext: string;
    readonly previous: string;
    readonly noPrevious: string;
    readonly variants: string;
    readonly related: string;
    readonly noRelated: string;
    readonly variantOf: string;
    readonly meterLabel: string;
    readonly lengthLabel: string;
    readonly themeLabel: string;
    readonly muallaqaTitle: (poet: string) => string;
    readonly listSeparator: string;
    readonly translatedBy: (name: string) => string;
    readonly machineTranslated: string;
    readonly readOriginal: string;
    readonly metaDescription: (meta: PoemMeta) => string;
  };
};
