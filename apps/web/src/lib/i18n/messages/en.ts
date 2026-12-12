import type { Messages } from './types';

const plural = new Intl.PluralRules('en');
const number = new Intl.NumberFormat('en');

function counted(one: string, other: string): (count: number) => string {
  return (count) => `${number.format(count)} ${plural.select(count) === 'one' ? one : other}`;
}

const poems = counted('poem', 'poems');
const verses = counted('verse', 'verses');
const words = counted('word', 'words');

export const en = {
  siteName: 'Qafiyah',
  tagline: 'Classical Arabic poetry in translation',
  homeDescription:
    'Classical Arabic poems translated into English, each linked to its original Arabic text on Qafiyah.',
  skipToContent: 'Skip to content',
  arabicSite: 'العربية',
  sections: {
    poems: 'Poems',
    poets: 'Poets',
    feelings: 'Feelings',
    words: 'Words by ending',
    meters: 'Meters',
    rhymes: 'Rhymes',
    themes: 'Themes',
    collections: 'Collections',
  },
  sectionDescriptions: {
    poets: 'Arabic poets whose poems are translated into English on Qafiyah.',
    feelings: 'The feelings that translated Arabic verses express.',
    words: 'Arabic words grouped by the letters they end with, with their meanings in English.',
    meters: 'The meters of classical Arabic poetry, with translated poems in each.',
    rhymes: 'The rhyme letters of classical Arabic poetry, with translated poems in each.',
    themes: 'The themes of classical Arabic poetry, with translated poems in each.',
    collections: 'Collections of classical Arabic poems, with their translations.',
  },
  labels: {
    era: 'Era',
    meter: 'Meter',
    theme: 'Theme',
    rhyme: 'Rhyme',
    poemType: 'Form',
    allEras: 'All eras',
  },
  poem: {
    readOriginal: 'Read the original Arabic poem',
    originalTitle: 'Original title',
    translatedBy: (name) => `Translated by ${name}`,
    machineTranslated:
      'This is a machine translation and may miss some of the meaning. The Arabic original is the reference.',
    source: (source) => `Source: ${source}`,
    excerpt: (shown, total) =>
      `This translation covers ${verses(shown)} of the poem's ${number.format(total)}.`,
    description: (title, poet, opening) =>
      opening === ''
        ? `"${title}" by ${poet}, translated from the Arabic.`
        : `"${title}" by ${poet}, translated from the Arabic. It opens: ${opening}`,
    by: (poet) => `by ${poet}`,
  },
  poet: {
    originalName: 'Name in Arabic',
    poemsHeading: (poet) => `Poems by ${poet}`,
    description: (poet, count) =>
      count === 0
        ? `${poet}, an Arabic poet, on Qafiyah.`
        : `${poet}, an Arabic poet, with ${poems(count)} translated into English on Qafiyah.`,
    readOriginal: 'Read this poet in Arabic',
    machineTranslatedBio:
      'This biography is a machine translation and may contain errors. The Arabic page is the reference.',
  },
  term: {
    poemsHeading: (term) => `Poems in ${term}`,
    description: (term, section, count) =>
      `${term}: ${poems(count)} of classical Arabic poetry translated into English, listed under ${section.toLowerCase()} on Qafiyah.`,
    originalName: 'Name in Arabic',
  },
  feeling: {
    versesHeading: (feeling) => `Verses of ${feeling}`,
    description: (feeling, count) =>
      `${verses(count)} of classical Arabic poetry that express ${feeling.toLowerCase()}, translated into English.`,
  },
  word: {
    heading: (ending) => `Arabic words ending in ${ending}`,
    description: (ending, count) =>
      `${words(count)} in classical Arabic poetry end in ${ending}. See them with their meanings in English.`,
    shorter: 'Shorter endings',
    longer: 'Longer endings',
    word: 'Word',
    meaning: 'Meaning',
    uses: 'Uses',
  },
  formatNumber: (value) => number.format(value),
  counts: { poems, verses, words },
  paging: { previous: 'Previous', next: 'Next' },
} as const satisfies Messages;
