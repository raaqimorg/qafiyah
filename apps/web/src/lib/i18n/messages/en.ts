import { SITE_NAME_EN } from '@/lib/constants/site-meta';

const withoutEndPunctuation = (text: string): string => text.replace(/[\s.,;:!?…]+$/u, '');

import type {
  AccountText,
  CountKind,
  FeelingsText,
  Messages,
  PagesText,
  SearchResultsText,
  TermPageText,
  TermSample,
  TermSection,
  WordEndingsText,
} from './types';

const plural = new Intl.PluralRules('en');
const number = new Intl.NumberFormat('en');

function counted(one: string, other: string): (count: number) => string {
  return (count) => `${number.format(count)} ${plural.select(count) === 'one' ? one : other}`;
}

const NOUNS = {
  eras: ['era', 'eras'],
  poemTypes: ['form', 'forms'],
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
} as const satisfies Readonly<Record<CountKind, readonly [string, string]>>;

const SITE = 'Qafiyah';

const poetsPart = (poets: readonly string[]) =>
  poets.length > 0 ? `, with poets such as ${poets.join(' and ')}` : '';
const samplePart = (sample: TermSample | undefined) =>
  sample ? `, among them "${sample.title}" by ${sample.poet}` : '';
const names = (known: readonly { readonly name: string }[]) =>
  known.map((term) => term.name).join(', ');

const terms = {
  meters: {
    titleLead: (name) => `The ${name} meter: its poems and poets`,
    description: (name, poemsLabel, poets) =>
      `Arabic poems in the ${name} meter: ${poemsLabel}${poetsPart(poets)}.`,
    jsonLdName: (name) => `Poems in the ${name} meter`,
    jsonLdDescLead: (name) => `A collection of poems in the ${name} meter`,
    heading: (name, poemsLabel) => `Poems in the ${name} meter (${poemsLabel})`,
    emptyText: 'No poems use this meter.',
    indexTitle: 'Meters of Arabic poetry',
    indexDescription: (known, termsLabel) =>
      `${termsLabel} of Arabic poetry, led by ${names(
        [...known].sort((a, b) => b.poemsCount - a.poemsCount).slice(0, 6)
      )}.`,
    indexJsonLdName: 'Poetic meters',
    indexJsonLdList: (termsLabel) => `Every poetic meter on ${SITE}: ${termsLabel}`,
    indexJsonLdItem: (name, poemsLabel) => `Poems in the ${name} meter: ${poemsLabel}`,
    indexHeading: (termsLabel) => `All meters (${termsLabel})`,
  },
  rhymes: {
    titleLead: (name) => `Poems rhyming on ${name}`,
    description: (name, poemsLabel, _poets, sample) =>
      `Arabic poems rhyming on ${name}: ${poemsLabel}${samplePart(sample)}.`,
    jsonLdName: (name) => `Poems rhyming on ${name}`,
    jsonLdDescLead: (name) => `A collection of poems rhyming on ${name}`,
    heading: (name, poemsLabel) => `${name} (${poemsLabel})`,
    emptyText: 'No poems use this rhyme.',
    indexTitle: 'Rhymes of Arabic poetry',
    indexDescription: (_known, termsLabel) =>
      `Rhymes of Arabic poetry from hamza to ya: ${termsLabel}, each with its count of poems.`,
    indexJsonLdName: 'Rhymes',
    indexJsonLdList: (termsLabel) => `Every rhyme on ${SITE}: ${termsLabel}`,
    indexJsonLdItem: (name, poemsLabel) => `Poems rhyming on ${name}: ${poemsLabel}`,
    indexHeading: (termsLabel) => `All rhymes (${termsLabel})`,
  },
  themes: {
    titleLead: (name) => `${name} poetry`,
    description: (name, poemsLabel, poets) =>
      `Arabic poems on ${name}: ${poemsLabel}${poetsPart(poets)}.`,
    jsonLdName: (name) => `Poems on ${name}`,
    jsonLdDescLead: (name) => `A collection of poems on the theme of ${name}`,
    heading: (name, poemsLabel) => `Poems on ${name} (${poemsLabel})`,
    emptyText: 'No poems have this theme.',
    indexTitle: 'Themes of Arabic poetry',
    indexDescription: (known) => `Themes of Arabic poetry: ${names(known)}.`,
    indexJsonLdName: 'Poetic themes',
    indexJsonLdList: (termsLabel) => `Every poetic theme on ${SITE}: ${termsLabel}`,
    indexJsonLdItem: (name, poemsLabel) => `Poems on ${name}: ${poemsLabel}`,
    indexHeading: (termsLabel) => `All themes (${termsLabel})`,
  },
  collections: {
    titleLead: (name) => name,
    description: (name, poemsLabel, _poets, sample) =>
      `Poems in ${name}: ${poemsLabel}${samplePart(sample)}.`,
    jsonLdName: (name) => `Poems in ${name}`,
    jsonLdDescLead: (name) => `The poems of ${name}`,
    heading: (name, poemsLabel) => `Poems in ${name} (${poemsLabel})`,
    emptyText: 'This collection has no poems.',
    indexTitle: 'Collections of Arabic poetry',
    indexDescription: (known) =>
      `Collections and anthologies of Arabic poetry on ${SITE}: ${names(known)}, each with its count of poems.`,
    indexJsonLdName: 'Poetry collections',
    indexJsonLdList: (termsLabel) => `Every poetry collection on ${SITE}: ${termsLabel}`,
    indexJsonLdItem: (name, poemsLabel) => `Poems in ${name}: ${poemsLabel}`,
    indexHeading: (termsLabel) => `All collections (${termsLabel})`,
  },
} as const satisfies Readonly<Record<TermSection, TermPageText>>;

const feelings = {
  tree: 'Feelings wheel',
  indexTitle: 'Feelings wheel of Arabic poetry',
  indexDescription:
    'Not sure how to put a feeling into words? Pick the nearest one on the feelings wheel and read the poetry that matches it.',
  indexJsonLdDescription:
    'The feelings on the feelings wheel, with the Arabic verses that express each one',
  heading: (feeling) => `Verses on ${feeling.toLowerCase()}`,
  itemDescription: (feeling, versesLabel) => `Verses on ${feeling.toLowerCase()} (${versesLabel})`,
  description: (feeling, versesLabel, poets) =>
    `Verses on ${feeling.toLowerCase()} from pre-Islamic to Andalusian poetry: ${versesLabel}${
      poets.length === 0 ? '' : `, by poets such as ${poets.join(' and ')}`
    }.`,
} as const satisfies FeelingsText;

const wordEndings = {
  indexHeading: 'Arabic words by their last letter',
  indexDescription:
    'The words of Arabic poetry, grouped by their last letters. Pick a letter to browse the words that end in it, then narrow to two, three, and four letters.',
  label: (ending, translated) => translated ?? ending,
  heading: (ending, translated) => `Arabic words ending in ${translated ?? ending}`,
  description: (heading, wordsLabel, firstWords) =>
    `${heading}: ${wordsLabel} of Arabic poetry, ordered by how often they close a verse, among them ${firstWords.join(', ')}.`,
  longer: 'Longer endings',
} as const satisfies WordEndingsText;

const searchResults = {
  noResultsFor: (query) => `No results for "${query}"`,
  pageTitle: (query) => `Search for "${query}"`,
  found: (resultsLabel, capped) => (capped ? `More than ${resultsLabel}` : resultsLabel),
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
} as const satisfies SearchResultsText;

const pages = {
  about: {
    title: 'About us',
    description:
      'Qafiyah is a website for reading and searching Arabic poetry, a project of Raaqim.',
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
} as const satisfies PagesText;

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
  keysTitle: 'API keys',
  usageThisHour: (used, requests) =>
    `${number.format(used)} of ${number.format(requests)} requests this hour`,
  planName: (slug) =>
    ({ free: 'Free', premium: 'Premium', enterprise: 'Enterprise' } as Record<string, string>)[
      slug
    ] ?? slug,
  copyKeyNow: 'Copy your key now. It will not be shown again.',
  copy: 'Copy',
  copied: 'Copied',
  noKeys: 'No keys yet.',
  revoke: 'Revoke',
  revokeKey: (prefix) => `Revoke key ${prefix}`,
  revokeTitle: (prefix) => `Revoke key ${prefix}?`,
  revokeWarning: 'Apps that use this key stop working at once. You cannot undo this.',
  cancel: 'Cancel',
  newKeyLabel: 'Your new API key',
  createKey: 'Create a key',
  howToUse: 'How to use it',
  howToUseLead:
    'The API returns JSON for everything on Qafiyah: poems, poets, meters, rhymes, themes, eras, and collections, and search. The details are in the',
  fullDocs: 'full documentation',
  usageLimits: 'Usage limits',
} as const satisfies AccountText;

export const en = {
  locale: 'en',
  count: (kind, count) => {
    const [one, other] = NOUNS[kind];
    return counted(one, other)(count);
  },
  number: (value) => number.format(value),
  errors: {
    unexpected: 'Sorry, something went wrong.',
    loadFailed: 'Could not load the data.',
    retry: 'Try again',
    goHome: 'Back to the home page',
    supportPrefix: 'If the problem continues, write to us at',
  },
  search: {
    currentHeaderTitle: 'Arabic poetry reference',
    search: 'Search',
    filtersTitle: 'Filters',
    erasLabel: 'Eras',
    metersLabel: 'Meters',
    poemTypesLabel: 'Forms',
    themesLabel: 'Themes',
    collectionsLabel: 'Collections',
    rhymesLabel: 'Rhymes',
    allPlaceholder: 'All',
    noFilterResultsText: 'No results with these filters',
    arabicOnlyError: 'Search in Arabic or English',
    poemsSearchPlaceholder: 'Search more than 6 million verses',
    poetsSearchPlaceholder: 'Search for a poet',
    maxLengthErrorTemplate: 'The text must not be longer than {n} characters',
    poemsSectionTitle: 'Poems',
    poetsSectionTitle: 'Poets',
    loadMorePoems: 'Load more',
    exactLabel: 'Exact match',
    searching: 'Searching',
    stillTrying: 'Still trying to reach the results',
  },
  feelingVerse: {
    copyVerse: 'Copy the verse',
    verseCopied: 'Verse copied',
  },
  toolbar: {
    label: 'Reading tools',
    fontSizeDecrease: 'Make the poem text smaller',
    fontSizeIncrease: 'Make the poem text larger',
    spacingDecrease: 'Less space between verses',
    spacingIncrease: 'More space between verses',
    hideTashkeel: 'Hide the diacritics',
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
    quote: 'Share',
    quoteTitle: 'Share the verses',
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
  terms,
  feelings,
  wordEndings,
  searchResults,
  pages,
  account,
  poets: {
    indexTitle: 'Arab poets and their poems',
    indexDescription:
      'The poets on Qafiyah. Browse the poems of Arab poets from the pre-Islamic era to today, in English translation.',
    indexListName: 'List of poets',
    indexListDescription: 'A list of every poet on Qafiyah',
    headingEra: (era, count) => `Poets of the ${era} era (${count})`,
    headingSearch: (query, count) => `Results for ${query} (${count})`,
    headingAll: (count) => `All poets (${count})`,
    emptyFiltered: 'No matching poets',
    empty: 'No more poets',
    diwan: (poet) => `Poems of ${poet}`,
    descriptionLead: (poet) => `The poems of ${poet} on Qafiyah.`,
    summary: (era, poems) => `A poet${era === undefined ? '' : ` of the ${era} era`} with ${poems}`,
    samples: (titles, all) => {
      if (titles.length === 0) return '';
      const quoted = titles.map((title) => `"${title}"`);
      return `${all ? ': ' : ', including '}${quoted.join(' and ')}`;
    },
    personDescription: (poet, poems) => `Poems of ${poet} (${poems})`,
    worksName: (poet) => `Poems by ${poet}`,
    workDescription: (title, meter) => `The poem "${title}" in the ${meter} meter`,
    showMore: 'Show more',
    collapse: 'Show less',
    searchByName: 'Search for a poet by name',
    clearSearch: 'Clear the search',
    noMatchingPoems: 'No matching poems.',
    noPoems: 'No poems by this poet.',
  },
  notFound: { code: '404', message: 'Page not found' },
  serverError: { code: '500', message: 'Server error' },
  chrome: {
    skipToContent: 'Skip to content',
    mainMenu: 'Main menu',
    languages: { ar: 'Arabic', en: 'English' },
    homeLabel: 'Qafiyah - Home',
    menu: 'Menu',
    nav: {
      home: 'Home',
      poets: 'Poets',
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
      links: 'Links',
      theme: 'Theme',
      themeSystem: 'System',
      themeLight: 'Light',
      themeDark: 'Dark',
      x: 'X',
      telegram: 'Telegram',
      github: 'GitHub',
      about: 'About',
      sponsorship: 'Sponsorship',
      developers: 'Developers',
      privacy: 'Privacy',
      terms: 'Terms',
    },
  },
  siteName: SITE_NAME_EN,
  tagline: 'Classical Arabic poetry',
  homeDescription:
    'We collect the poetry of the Arabs. Ibn Abbas said: poetry is the record of the Arabs; when a word of the Quran eludes us, we seek it there.',
  poem: {
    adjacentNav: "Browse the poet's poems",
    next: 'Next poem',
    noNext: 'No next poem',
    previous: 'Previous poem',
    noPrevious: 'No previous poem',
    recensions: 'Other versions of the poem',
    related: 'Similar poems',
    noRelated: 'No similar poems yet.',
    recensionOf: 'This is another version of the poem',
    meterLabel: 'Meter',
    lengthLabel: 'Length',
    themeLabel: 'Theme',
    muallaqaTitle: (poet) => `Mu'allaqa of ${poet}`,
    listSeparator: ', ',
    translatedBy: (name) => `Translated by ${name}.`,
    machineTranslated: 'Machine translation.',
    readOriginal: 'Read the original Arabic poem',
    metaDescription: ({ title, poet, meter, opening }) => {
      const bareTitle = withoutEndPunctuation(title);
      const lead = `${bareTitle}: a poem by ${poet}${meter === undefined ? '' : ` in the ${meter} meter`}, translated from the Arabic.`;
      return opening === '' || withoutEndPunctuation(opening) === bareTitle
        ? lead
        : `${lead} It opens: ${opening}`;
    },
  },
} as const satisfies Messages;
