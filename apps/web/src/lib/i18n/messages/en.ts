import { SITE_NAME_EN } from '@/lib/seo/site';

import type { BrowsableTaxonomy } from '@/lib/browsable-taxonomies';

const withoutEndPunctuation = (text: string): string => text.replace(/[\s.,;:!?…]+$/u, '');

import type {
  AccountMessages,
  CountNoun,
  FeelingsMessages,
  Messages,
  PagesMessages,
  SearchResultsMessages,
  TermPageMessages,
  TermExample,
  WordEndingsMessages,
} from './types';

const plural = new Intl.PluralRules('en');
const number = new Intl.NumberFormat('en');

function counted(one: string, other: string): (count: number) => string {
  return (count) => `${number.format(count)} ${plural.select(count) === 'one' ? one : other}`;
}

const NOUNS = {
  eras: ['era', 'eras'],
  poemTypes: ['poem type', 'poem types'],
  meters: ['meter', 'meters'],
  themes: ['theme', 'themes'],
  rhymes: ['rhyme', 'rhymes'],
  collections: ['collection', 'collections'],
  poems: ['poem', 'poems'],
  words: ['word', 'words'],
  verses: ['verse', 'verses'],
  poets: ['poet', 'poets'],
  letters: ['letter', 'letters'],
  requests: ['request', 'requests'],
  results: ['result', 'results'],
} as const satisfies Readonly<Record<CountNoun, readonly [string, string]>>;

const poetsPart = (poets: readonly string[]) =>
  poets.length > 0 ? `, with poets such as ${poets.join(' and ')}` : '';
const examplePart = (example: TermExample | undefined) =>
  example ? `, among them "${example.title}" by ${example.poet}` : '';
const names = (known: readonly { readonly name: string }[]) =>
  known.map((term) => term.name).join(', ');

const taxonomies = {
  eras: {
    titleLead: (name) => `Poetry of the ${name} era: its poems and poets`,
    description: (name, poemCountLabel, poets) =>
      `Arabic poems of the ${name} era: ${poemCountLabel}${poetsPart(poets)}.`,
    jsonLdName: (name) => `Poems of the ${name} era`,
    jsonLdDescriptionLead: (name) => `A collection of poems of the ${name} era`,
    heading: (name, poemCountLabel) => `Poems of the ${name} era (${poemCountLabel})`,
    emptyText: 'No poems belong to this era.',
    indexTitle: 'Eras of Arabic poetry',
    indexDescription: (known, termCountLabel) =>
      `${termCountLabel} of Arabic poetry, in order: ${names(known)}.`,
    indexJsonLdName: 'Eras of poetry',
    indexJsonLdList: (termCountLabel) =>
      `Every era of poetry on ${SITE_NAME_EN}: ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `Poems of the ${name} era: ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `All eras (${termCountLabel})`,
  },
  meters: {
    titleLead: (name) => `The ${name} meter: its poems and poets`,
    description: (name, poemCountLabel, poets) =>
      `Arabic poems in the ${name} meter: ${poemCountLabel}${poetsPart(poets)}.`,
    jsonLdName: (name) => `Poems in the ${name} meter`,
    jsonLdDescriptionLead: (name) => `A collection of poems in the ${name} meter`,
    heading: (name, poemCountLabel) => `Poems in the ${name} meter (${poemCountLabel})`,
    emptyText: 'No poems use this meter.',
    indexTitle: 'Meters of Arabic poetry',
    indexDescription: (known, termCountLabel) =>
      `${termCountLabel} of Arabic poetry, led by ${names(
        [...known].sort((a, b) => b.poemCount - a.poemCount).slice(0, 6)
      )}.`,
    indexJsonLdName: 'Poetic meters',
    indexJsonLdList: (termCountLabel) => `Every poetic meter on ${SITE_NAME_EN}: ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `Poems in the ${name} meter: ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `All meters (${termCountLabel})`,
  },
  rhymes: {
    titleLead: (name) => `Poems rhyming on ${name}`,
    description: (name, poemCountLabel, _poets, example) =>
      `Arabic poems rhyming on ${name}: ${poemCountLabel}${examplePart(example)}.`,
    jsonLdName: (name) => `Poems rhyming on ${name}`,
    jsonLdDescriptionLead: (name) => `A collection of poems rhyming on ${name}`,
    heading: (name, poemCountLabel) => `${name} (${poemCountLabel})`,
    emptyText: 'No poems use this rhyme.',
    indexTitle: 'Rhymes of Arabic poetry',
    indexDescription: (_known, termCountLabel) =>
      `Rhymes of Arabic poetry from hamza to ya: ${termCountLabel}, each with its count of poems.`,
    indexJsonLdName: 'Rhymes',
    indexJsonLdList: (termCountLabel) => `Every rhyme on ${SITE_NAME_EN}: ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `Poems rhyming on ${name}: ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `All rhymes (${termCountLabel})`,
  },
  themes: {
    titleLead: (name) => `${name} poetry`,
    description: (name, poemCountLabel, poets) =>
      `Arabic poems on ${name}: ${poemCountLabel}${poetsPart(poets)}.`,
    jsonLdName: (name) => `Poems on ${name}`,
    jsonLdDescriptionLead: (name) => `A collection of poems on the theme of ${name}`,
    heading: (name, poemCountLabel) => `Poems on ${name} (${poemCountLabel})`,
    emptyText: 'No poems have this theme.',
    indexTitle: 'Themes of Arabic poetry',
    indexDescription: (known) => `Themes of Arabic poetry: ${names(known)}.`,
    indexJsonLdName: 'Poetic themes',
    indexJsonLdList: (termCountLabel) => `Every poetic theme on ${SITE_NAME_EN}: ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `Poems on ${name}: ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `All themes (${termCountLabel})`,
  },
  collections: {
    titleLead: (name) => name,
    description: (name, poemCountLabel, _poets, example) =>
      `Poems in ${name}: ${poemCountLabel}${examplePart(example)}.`,
    jsonLdName: (name) => `Poems in ${name}`,
    jsonLdDescriptionLead: (name) => `The poems of ${name}`,
    heading: (name, poemCountLabel) => `Poems in ${name} (${poemCountLabel})`,
    emptyText: 'This collection has no poems.',
    indexTitle: 'Collections of Arabic poetry',
    indexDescription: (known) =>
      `Collections and anthologies of Arabic poetry on ${SITE_NAME_EN}: ${names(known)}, each with its count of poems.`,
    indexJsonLdName: 'Poetry collections',
    indexJsonLdList: (termCountLabel) =>
      `Every poetry collection on ${SITE_NAME_EN}: ${termCountLabel}`,
    indexJsonLdItem: (name, poemCountLabel) => `Poems in ${name}: ${poemCountLabel}`,
    indexHeading: (termCountLabel) => `All collections (${termCountLabel})`,
  },
} as const satisfies Readonly<Record<BrowsableTaxonomy, TermPageMessages>>;

const feelings = {
  wheel: 'Feelings wheel',
  indexTitle: 'Feelings wheel of Arabic poetry',
  indexDescription:
    'Not sure how to put a feeling into words? Pick the nearest one on the feelings wheel and read the poetry that matches it.',
  indexJsonLdDescription:
    'The feelings on the feelings wheel, with the Arabic verses that express each one',
  heading: (feeling) => `Verses on ${feeling.toLowerCase()}`,
  itemDescription: (feeling, verseCountLabel) =>
    `Verses on ${feeling.toLowerCase()} (${verseCountLabel})`,
  description: (feeling, verseCountLabel, poets) =>
    `Verses on ${feeling.toLowerCase()} from pre-Islamic to Andalusian poetry: ${verseCountLabel}${
      poets.length === 0 ? '' : `, by poets such as ${poets.join(' and ')}`
    }.`,
} as const satisfies FeelingsMessages;

const wordEndings = {
  indexTitle: 'Arabic words by their last letter',
  indexHeading: (letterCountLabel) => `Arabic words by their last letter (${letterCountLabel})`,
  indexDescription:
    'The words of Arabic poetry, grouped by their last letters. Pick a letter to browse the words that end in it, then narrow to two, three, and four letters.',
  label: (wordEnding, translation) => translation ?? wordEnding,
  heading: (wordEnding, translation) => `Arabic words ending in ${translation ?? wordEnding}`,
  description: (heading, wordCountLabel, firstWords) =>
    `${heading}: ${wordCountLabel} of Arabic poetry, ordered by how often they close a verse, among them ${firstWords.join(', ')}.`,
  longerWordEndings: 'Longer endings',
} as const satisfies WordEndingsMessages;

const searchResults = {
  noResultsFor: (query) => `No results for "${query}"`,
  pageTitle: (query) => `Search for "${query}"`,
  found: (resultCountLabel, isCapped) =>
    isCapped ? `More than ${resultCountLabel}` : resultCountLabel,
  without: {
    filters: 'without the filters',
    exact: 'without exact matching',
    'filters-and-exact': 'without the filters and exact matching',
  },
  broaden: {
    filters: 'Remove the filters',
    exact: 'Turn off exact matching',
    'filters-and-exact': 'Remove the filters and exact matching',
  },
  needsJavaScript: 'Search needs JavaScript turned on in the browser.',
  browsePoets: 'Browse the poets',
} as const satisfies SearchResultsMessages;

const pages = {
  about: {
    title: 'About us',
    description:
      'Qafiyah is a catalog of Arabic poetry, from the pre-Islamic era to the present, to read and search, a project of Raaqim.',
  },
  privacy: {
    title: 'Privacy policy',
    description:
      'The information Qafiyah may collect when you use the site, the API, and the MCP server.',
  },
  terms: {
    title: 'Terms of use',
    description: 'The terms for using the Qafiyah site, the API, and the MCP server.',
  },
  developers: {
    title: 'For developers',
    description:
      'The Qafiyah API for poems, poets, meters, rhymes, themes, collections, and search, with usage limits.',
  },
  sponsorship: {
    title: 'Sponsorship',
    description: 'The sponsor banner at the top of every Qafiyah page.',
  },
  login: { title: 'Sign in', description: 'Sign in to your Qafiyah account.' },
  account: { title: 'My account', description: 'Account settings and API keys.' },
} as const satisfies PagesMessages;

const account = {
  chooseMethod: 'Sign in with one of these methods',
  signInFailed: 'Sign in failed. Try again.',
  signInEmailTaken:
    'An account with this email already exists. Sign in with the method you used before.',
  continueWithGoogle: 'Continue with Google',
  continueWithGithub: 'Continue with GitHub',
  backHome: 'Back to the home page',
  signOut: 'Sign out',
  signOutEverywhere: 'Sign out of all devices',
  actionFailed: 'That did not work. Try again.',
  apiKeysTitle: 'API keys',
  hourlyUsage: (count, limit) =>
    `${number.format(count)} of ${number.format(limit)} requests this hour`,
  planName: (slug) =>
    ({ free: 'Free', premium: 'Premium', enterprise: 'Enterprise' } as Record<string, string>)[
      slug
    ] ?? slug,
  copyApiKeyNow: 'Copy your API key now. It will not be shown again.',
  copy: 'Copy',
  copied: 'Copied',
  noApiKeys: 'No API keys yet.',
  revoke: 'Revoke',
  revokeApiKey: (prefix) => `Revoke API key ${prefix}`,
  revokeApiKeyTitle: (prefix) => `Revoke API key ${prefix}?`,
  revokeWarning: 'Apps that use this API key stop working at once. You cannot undo this.',
  cancel: 'Cancel',
  newApiKeyLabel: 'Your new API key',
  createApiKey: 'Create an API key',
  howToUse: 'How to use it',
  howToUseLead:
    'The API returns JSON for everything on Qafiyah: poems, poets, meters, rhymes, themes, eras, and collections, and search. The details are in the',
  fullDocs: 'full documentation',
  usageLimits: 'Usage limits',
} as const satisfies AccountMessages;

export const en = {
  locale: 'en',
  count: (noun, count) => {
    const [one, other] = NOUNS[noun];
    return counted(one, other)(count);
  },
  number: (value) => number.format(value),
  pageNumber: (lead, page) => `${lead}, page ${number.format(page)}`,
  errors: {
    unexpected: 'Sorry, something went wrong.',
    loadFailed: 'Could not load the data.',
    retry: 'Try again',
    goHome: 'Back to the home page',
    supportPrefix: 'If the problem continues, write to us at',
  },
  search: {
    search: 'Search',
    filtersTitle: 'Filters',
    erasLabel: 'Eras',
    metersLabel: 'Meters',
    poemTypesLabel: 'Poem types',
    themesLabel: 'Themes',
    collectionsLabel: 'Collections',
    poetLabel: 'Poet',
    poetSearchPlaceholder: 'Search by poet name',
    rhymesLabel: 'Rhymes',
    allPlaceholder: 'All',
    noFilteredResults: 'No results with these filters',
    unsupportedQueryError: 'Search in Arabic or English',
    poemsSearchPlaceholder: 'Search more than 6 million verses',
    maxLengthErrorTemplate: 'The text must not be longer than {n} characters',
    poemsSectionTitle: 'Poems',
    poetsSectionTitle: 'Poets',
    loadMorePoems: 'Load more',
    exactLabel: 'Exact match',
    searching: 'Searching',
    stillTrying: 'Still trying to reach the results',
  },
  feelingVerse: {
    copy: 'Copy the verse',
    copied: 'Verse copied',
  },
  toolbar: {
    label: 'Reading tools',
    fontSizeDecrease: 'Make the poem text smaller',
    fontSizeIncrease: 'Make the poem text larger',
    spacingDecrease: 'Less space between verses',
    spacingIncrease: 'More space between verses',
    hideDiacritics: 'Hide the diacritics',
    copyPoem: 'Copy the poem',
    poemCopied: 'Poem copied',
    copyFailed: 'Could not copy. Try again, or copy the text by hand.',
    fontSizeStatus: 'Text size',
    spacingStatus: 'Verse spacing',
  },
  share: {
    open: 'Open the share window',
    close: 'Close the share window',
    poemTitle: 'Share the poem',
    poetTitle: 'Share the poet page',
    selectedVerses: 'Share',
    selectedVersesTitle: 'Share the verses',
    x: 'Share on X',
    facebook: 'Share on Facebook',
    whatsapp: 'Share on WhatsApp',
    telegram: 'Share on Telegram',
    image: 'Share as an image',
    imageFile: 'qafiyah',
    imageFailed: 'Could not create the image',
  },
  shareNetworks: {
    x: 'X',
    whatsapp: 'WhatsApp',
    facebook: 'Facebook',
    telegram: 'Telegram',
    image: 'Image',
  },
  taxonomies,
  feelings,
  wordEndings,
  searchResults,
  pages,
  account,
  poets: {
    indexTitle: 'Arab poets and their poems',
    indexDescription:
      'Browse the poems of more than 17,000 Arab poets in English translation, from the pre-Islamic era to today, ranked by poem count. Search by name or pick an era.',
    indexListName: 'List of poets',
    indexListDescription: 'A list of every poet on Qafiyah',
    headingEra: (era, count) => `Poets of the ${era} era (${count})`,
    headingSearch: (query, count) => `Results for ${query} (${count})`,
    headingAll: (count) => `All poets (${count})`,
    emptyFiltered: 'No matching poets',
    empty: 'No more poets',
    poetTitle: (poet) => `Poems of ${poet}`,
    descriptionLead: (poet) => `The poems of ${poet} on Qafiyah.`,
    poetSummary: (era, poems) =>
      `A poet${era === undefined ? '' : ` of the ${era} era`} with ${poems}`,
    exampleTitles: (titles, isAll) => {
      if (titles.length === 0) return '';
      const quoted = titles.map((title) => `"${title}"`);
      return `${isAll ? ': ' : ', including '}${quoted.join(' and ')}`;
    },
    jsonLdPoetDescription: (poet, poems) => `Poems of ${poet} (${poems})`,
    jsonLdPoemListName: (poet) => `Poems by ${poet}`,
    jsonLdPoemDescription: (title, meter) => `The poem "${title}" in the ${meter} meter`,
    showMore: 'Show more',
    collapse: 'Show less',
    searchByName: 'Search for a poet by name',
    clearSearch: 'Clear the search',
    noMatchingPoems: 'No matching poems.',
    noPoems: 'No poems by this poet.',
  },
  notFound: { status: '404', message: 'Page not found' },
  serverError: { status: '500', message: 'Server error' },
  layout: {
    skipToContent: 'Skip to content',
    mainMenu: 'Main menu',
    homeLabel: 'Qafiyah - Home',
    menu: 'Menu',
    nav: {
      home: 'Home',
      poets: 'Poets',
      eras: 'Eras',
      feelings: 'Feelings',
      themes: 'Themes',
      meters: 'Meters',
      rhymes: 'Rhymes',
      words: 'Words',
      collections: 'Collections',
    },
    breadcrumbs: 'Breadcrumb',
    sponsorAside: 'Site sponsor',
    sponsorSpace: 'Open to one sponsor',
    sponsorLearnMore: 'Learn more',
    opensInNewTab: 'Opens in a new tab',
    account: 'My account',
    randomPoem: 'Random poem',
    pagination: 'Pagination',
    nextPage: 'Next',
    previousPage: 'Previous',
    clearAll: 'Clear all',
    searchIn: (label) => `Search ${label.toLowerCase()}`,
    noMatches: 'No matches',
    clear: 'Clear',
    randomPoemFailed: 'Could not load. Tap to try again.',
    footer: {
      label: 'Site links',
      more: 'More',
      colorScheme: 'Appearance',
      colorSchemeSystem: 'System',
      colorSchemeLight: 'Light',
      colorSchemeDark: 'Dark',
      x: 'X',
      telegram: 'Telegram',
      github: 'GitHub',
      about: 'About',
      switchLanguage: 'Switch language',
      sponsorship: 'Sponsorship',
      developers: 'Developers',
      privacy: 'Privacy',
      terms: 'Terms',
      cookieSettings: 'Cookie settings',
    },
    consent: {
      label: 'Cookies',
      text: 'We use Google Analytics to learn how the site is used. May it store cookies in your browser?',
      privacy: 'Privacy policy',
      accept: 'Allow',
      decline: "Don't allow",
    },
  },
  siteName: SITE_NAME_EN,
  tagline: 'The Arabic poetry catalog',
  homeDescription:
    'We collect the poetry of the Arabs. Ibn Abbas said: poetry is the record of the Arabs; when a word of the Quran eludes us, we seek it there.',
  poem: {
    previousNextNav: "Browse the poet's poems",
    next: 'Next poem',
    noNext: 'No next poem',
    previous: 'Previous poem',
    noPrevious: 'No previous poem',
    variants: 'Other variants of the poem',
    related: 'Similar poems',
    noRelated: 'No similar poems yet.',
    variantOf: 'This poem is a variant of',
    meterLabel: 'Meter',
    rhymeLabel: 'Rhyme',
    verseCountLabel: 'Length',
    themeLabel: 'Theme',
    muallaqaTitle: (poet) => `Mu'allaqa of ${poet}`,
    listSeparator: ', ',
    translatedBy: (name) => `Translated by ${name}.`,
    machineTranslated: 'Machine translation.',
    readOriginal: 'Read the original Arabic poem',
    metaDescription: ({ title, poet, verseCount, meter, rhyme, opening }) => {
      const bareTitle = withoutEndPunctuation(title);
      const details = `${meter === undefined ? '' : ` in the ${meter} meter`}${rhyme === undefined ? '' : `, rhyming on ${rhyme}`}`;
      const lead = `${bareTitle}: a poem of ${counted('verse', 'verses')(verseCount)} by ${poet}${details}, translated from the Arabic.`;
      return opening === '' || withoutEndPunctuation(opening) === bareTitle
        ? lead
        : `${lead} It opens: ${opening}`;
    },
  },
} as const satisfies Messages;
