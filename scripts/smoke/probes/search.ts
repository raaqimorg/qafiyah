import {
  MAX_FILTER_VALUE_COUNT,
  MAX_SEARCH_QUERY_LENGTH,
  MAX_SEARCH_RESULT_COUNT,
  SEARCH_POEMS_PER_PAGE,
  SEARCH_POETS_PER_PAGE,
  SEARCH_SECTIONS,
} from '@qafiyah/config';

import {
  ar,
  cursorOf,
  BIDI_OVERRIDE,
  BOM_PREFIXED,
  COMBINING_OVERFLOW,
  DIACRITICS_AR,
  DIACRITICS_ONLY,
  EMOJI_AT_LIMIT,
  EMOJI_OVER_LIMIT,
  NUL_QUERY,
  offsetCursor,
  PHRASE_AR,
  POET_QUERY_AR,
  PRESENTATION_FORM,
  QUERY_AR,
  rawSearch,
  rawSearchWithQuery,
  searchUrl,
  TATWEEL_AR,
  ZWNJ_AR,
} from '../checks';
import {
  expectJsonObject,
  expectOnlyEra,
  expectPoemResults,
  expectProblemJson,
} from '../checks/body';
import { FIXTURE_POET } from '../fixtures';
import { SEARCH } from '../target';

import type { Probe } from '../types';

export const searchOkProbes: readonly Probe[] = [
  { url: searchUrl({ query: QUERY_AR }), expect: 'ok', note: 'bare query, both sections' },
  { url: searchUrl({ query: QUERY_AR, sections: ['poems'] }), expect: 'ok', note: 'poems only' },
  {
    url: searchUrl({ query: 'هذا', sections: ['poems'] }),
    expect: 'ok',
    checks: [expectJsonObject, expectPoemResults],
    note: 'stopword-only query still finds poems',
  },
  {
    url: searchUrl({ query: POET_QUERY_AR, sections: ['poets'] }),
    expect: 'ok',
    note: 'poets only',
  },
  {
    url: searchUrl({ query: QUERY_AR, exact: 'false' }),
    expect: 'ok',
    note: 'exact=false (expanded match)',
  },
  {
    url: searchUrl({ query: QUERY_AR, exact: 'true' }),
    expect: 'ok',
    note: 'exact=true (literal match)',
  },
  {
    url: searchUrl({ query: PHRASE_AR, exact: 'true' }),
    expect: 'ok',
    note: 'multi-word literal phrase',
  },
  { url: searchUrl({ query: QUERY_AR, era: ['jahili'] }), expect: 'ok', note: 'era filter' },
  {
    url: searchUrl({ query: QUERY_AR, era: ['jahili', 'abbasi', 'umawi'] }),
    expect: 'ok',
    note: 'multiple eras',
  },
  {
    url: searchUrl({ query: QUERY_AR, sections: ['poems'], meter: ['albasit'] }),
    expect: 'ok',
    note: 'meter filter',
  },
  {
    url: searchUrl({ query: QUERY_AR, sections: ['poems'], rhyme: ['meem'] }),
    expect: 'ok',
    note: 'rhyme filter',
  },
  {
    url: searchUrl({ query: QUERY_AR, sections: ['poems'], theme: ['almadih'] }),
    expect: 'ok',
    note: 'theme filter',
  },
  {
    url: searchUrl({ query: QUERY_AR, sections: ['poems'], collection: ['almuallaqat'] }),
    expect: 'ok',
    note: 'collection filter',
  },
  {
    url: searchUrl({ query: QUERY_AR, sections: ['poems'], poemType: ['amudi'] }),
    expect: 'ok',
    note: 'poem type filter',
  },
  {
    url: searchUrl({ sections: ['poems'], era: ['jahili'], meter: ['albasit'] }),
    expect: 'ok',
    note: 'filter-only, empty query',
  },
  {
    url: searchUrl({ query: '', sections: ['poems'], era: ['jahili'] }),
    expect: 'ok',
    checks: [expectOnlyEra('poems', 'jahili')],
    note: 'era-only browse lists poems of that era',
  },
  {
    url: searchUrl({ query: '', sections: ['poets'], era: ['jahili'] }),
    expect: 'ok',
    checks: [expectOnlyEra('poets', 'jahili')],
    note: 'era-only browse lists poets of that era',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      sections: ['poems'],
      exact: 'true',
      era: ['abbasi'],
      meter: ['albasit'],
      rhyme: ['meem'],
      theme: ['almadih'],
      poemsCursor: offsetCursor(SEARCH_POEMS_PER_PAGE),
    }),
    expect: 'ok',
    note: 'kitchen-sink: query + every filter + page 2',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      poemsCursor: offsetCursor(2 * SEARCH_POEMS_PER_PAGE),
      poetsCursor: offsetCursor(SEARCH_POETS_PER_PAGE),
    }),
    expect: 'ok',
    note: 'independent section pagination',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      poemsCursor: offsetCursor(MAX_SEARCH_RESULT_COUNT - SEARCH_POEMS_PER_PAGE),
    }),
    expect: 'ok',
    note: 'poems page at the result window boundary',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      poetsCursor: offsetCursor(MAX_SEARCH_RESULT_COUNT - SEARCH_POETS_PER_PAGE),
      sections: ['poets'],
    }),
    expect: 'ok',
    note: 'poets page at the result window boundary',
  },
  {
    url: searchUrl({ query: 'ا'.repeat(MAX_SEARCH_QUERY_LENGTH) }),
    expect: 'ok',
    note: 'max-length query boundary',
  },
  {
    url: searchUrl({ query: QUERY_AR, extra: { foo: 'bar' } }),
    checks: [expectProblemJson('BAD_REQUEST')],
    note: 'an unknown param is refused by name',
  },
  { url: SEARCH, expect: 'ok', note: 'no params at all → defaults, both sections browse' },
  {
    url: searchUrl({ query: QUERY_AR, sections: ['poems'], poet: [FIXTURE_POET.slug] }),
    expect: 'ok',
    note: 'poems filtered by poet',
  },
  {
    url: searchUrl({ query: POET_QUERY_AR, sections: ['poets'], meter: ['albasit'] }),
    expect: 400,
    note: 'poem-only filter with the poets section is rejected',
  },
  {
    url: searchUrl({ sections: ['poets', 'poems'], rhyme: ['meem'] }),
    expect: 400,
    note: 'poem-only filter with both sections (incl. poets) is rejected',
  },
  {
    url: searchUrl({ query: POET_QUERY_AR, sections: ['poets'], poemType: ['hurr'] }),
    expect: 400,
    note: 'poem type filter with the poets section is rejected',
  },
  {
    url: searchUrl({ query: QUERY_AR, sections: ['poems', 'poems'] }),
    expect: 'ok',
    note: 'duplicate sections tolerated',
  },
  {
    url: searchUrl({ query: '   ' }),
    expect: 'ok',
    note: 'whitespace-only query not trimmed away',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      era: Array.from({ length: MAX_FILTER_VALUE_COUNT }, () => 'jahili'),
    }),
    expect: 'ok',
    note: 'filter values at the MAX_FILTER_VALUE_COUNT boundary',
  },
];

export const searchSemanticEdgeProbes: readonly Probe[] = [
  {
    url: searchUrl({ query: QUERY_AR, exact: 'maybe' }),
    expect: 400,
    note: 'invalid exact value rejected, not silently ignored',
  },
  {
    url: searchUrl({ query: QUERY_AR, exact: 'True' }),
    expect: 400,
    note: 'uppercase exact rejected (picklist is case-sensitive)',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      poetsCursor: offsetCursor(SEARCH_POETS_PER_PAGE),
      sections: ['poems'],
    }),
    expect: 'ok',
    note: 'valid poetsCursor present but section excluded',
  },
  {
    url: searchUrl({ query: QUERY_AR, era: ['jahili', 'jahili'] }),
    expect: 'ok',
    note: 'duplicate era slugs tolerated',
  },
];

export const searchUnicodeProbes: readonly Probe[] = [
  {
    url: searchUrl({ query: DIACRITICS_AR }),
    expect: 'ok',
    note: 'fully-voweled query (diacritics)',
  },
  { url: searchUrl({ query: TATWEEL_AR }), expect: 'ok', note: 'kashida/tatweel elongation' },
  { url: searchUrl({ query: ZWNJ_AR }), expect: 'ok', note: 'zero-width non-joiner inside word' },
  { url: searchUrl({ query: 'حب123abcXYZ' }), expect: 'ok', note: 'mixed Arabic/Latin/digit' },
  { url: searchUrl({ query: EMOJI_AT_LIMIT }), expect: 'ok', note: 'astral emoji exactly at cap' },
  {
    url: searchUrl({ query: DIACRITICS_ONLY }),
    expect: 200,
    note: 'combining marks with no base letters',
  },
  {
    url: searchUrl({ query: EMOJI_OVER_LIMIT }),
    expect: 400,
    note: 'emoji one past the character cap',
  },
  {
    url: searchUrl({ query: COMBINING_OVERFLOW }),
    expect: 400,
    note: 'combining-mark stack past code-point cap (1 grapheme)',
  },
  {
    url: searchUrl({ query: BIDI_OVERRIDE }),
    expect: 200,
    note: 'RLO/PDF direction override',
  },
  { url: searchUrl({ query: BOM_PREFIXED }), expect: 200, note: 'leading BOM / ZWNBSP' },
  {
    url: searchUrl({ query: PRESENTATION_FORM }),
    expect: 200,
    note: 'lam-alef ligature form',
  },
  {
    url: searchUrl({ query: NUL_QUERY }),
    expect: 400,
    note: 'embedded NUL byte (truncation)',
  },
];

export const searchEncodingProbes: readonly Probe[] = [
  { url: `${SEARCH}?query=%`, expect: 200, note: 'lone percent sign' },
  { url: `${SEARCH}?query=%zz`, expect: 200, note: 'invalid percent hex' },
  { url: `${SEARCH}?query=%e0%a4`, expect: 200, note: 'truncated UTF-8 sequence' },
  { url: `${SEARCH}?query=%0a%09%0d`, expect: 200, note: 'encoded control chars in value' },
  { url: `${SEARCH}?query=%2520`, expect: 'ok', note: 'double-encoded space → literal "%20"' },
  { url: `${SEARCH}?query=a+b`, expect: 'ok', note: 'plus-as-space in query value' },
  { url: `${SEARCH}?query=`, expect: 'ok', note: 'explicit empty query → defaults' },
  { url: `${SEARCH}?`, expect: 'ok', note: 'trailing bare question mark' },
  { url: `${SEARCH}?query`, expect: 200, note: 'value-less key (no =)' },
  {
    url: `${SEARCH}?query=${ar('حب')}&query=${ar('نار')}`,
    expect: 400,
    note: 'repeated scalar q (first/last/array?)',
  },
  {
    url: `${SEARCH}?${ar('سؤال')}=x`,
    expect: 400,
    note: 'non-ASCII param *key* (unknown, stripped)',
  },
];

export const searchArrayDecoderProbes: readonly Probe[] = [
  {
    url: rawSearchWithQuery('era%5B1000000%5D=jahili'),
    expect: 400,
    note: 'huge sparse index (no array-blowup OOM)',
  },
  {
    url: rawSearchWithQuery('sections%5B1%5D=poems&sections%5B0%5D=poets'),
    expect: 400,
    note: 'out-of-order indices',
  },
  {
    url: rawSearchWithQuery('sections%5B0%5D=poems&sections%5B0%5D=poets'),
    expect: 400,
    note: 'duplicate index (collision)',
  },
  {
    url: rawSearchWithQuery('sections%5B0%5D=poems&sections%5B5%5D=poets'),
    expect: 400,
    note: 'gap → sparse length may exceed maxLength',
  },
  {
    url: rawSearchWithQuery('era%5Bx%5D=jahili'),
    expect: 400,
    note: 'non-numeric index',
  },
  { url: rawSearchWithQuery('era%5B-1%5D=jahili'), expect: 400, note: 'negative index' },
  {
    url: rawSearchWithQuery('era%5B%5D=jahili'),
    expect: 400,
    note: 'empty PHP-style brackets',
  },
  {
    url: rawSearchWithQuery('era%5B0%5D%5B0%5D=jahili'),
    expect: 400,
    note: 'nested brackets (object-in-array)',
  },
  {
    url: rawSearch(`query%5B0%5D=${ar(QUERY_AR)}`),
    expect: 400,
    note: 'scalar q sent as array',
  },
];

export const searchCursorShapeProbes: readonly Probe[] = [
  { url: searchUrl({ query: QUERY_AR, poemsCursor: '' }), expect: 400, note: 'empty cursor' },
  {
    url: searchUrl({ query: QUERY_AR, poemsCursor: `${offsetCursor(20)}==` }),
    expect: 400,
    note: 'padded base64',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      poemsCursor: Buffer.from('{"offset":20}').toString('base64'),
    }),
    expect: 400,
    note: 'standard base64 alphabet',
  },
  {
    url: searchUrl({ query: QUERY_AR, poemsCursor: cursorOf({ offset: 20, extra: 1 }) }),
    expect: 400,
    note: 'unknown field in the cursor',
  },
  {
    url: searchUrl({ query: QUERY_AR, poemsCursor: cursorOf({ offset: 20.5 }) }),
    expect: 400,
    note: 'fractional offset',
  },
  {
    url: searchUrl({ query: QUERY_AR, poemsCursor: 'A'.repeat(2048) }),
    expect: 400,
    note: 'cursor past max length',
  },
  {
    url: searchUrl({ query: QUERY_AR, poemsCursor: offsetCursor(7) }),
    expect: 400,
    note: 'an offset between two pages is not a cursor any page gave out',
  },
];

export const searchAbsentSlugProbes: readonly Probe[] = [
  {
    url: searchUrl({ query: QUERY_AR, sections: ['poems'], meter: ['zzzzz'] }),
    expect: 'ok',
    note: 'well-formed nonexistent slug → empty, not 4xx',
  },
  { url: searchUrl({ query: QUERY_AR, era: ['a'] }), expect: 'ok', note: 'single-letter slug' },
  {
    url: searchUrl({ query: QUERY_AR, era: ['a--b'] }),
    expect: 'ok',
    note: 'double hyphen allowed by regex',
  },
  {
    url: searchUrl({ query: QUERY_AR, era: ['jahili-'] }),
    expect: 'ok',
    note: 'trailing hyphen allowed by regex',
  },
  {
    url: searchUrl({ query: QUERY_AR, theme: [''] }),
    expect: 400,
    note: 'empty-string slug fails ^[a-z]',
  },
  {
    url: searchUrl({ query: QUERY_AR, era: ['jahili', 'JAHILI'] }),
    expect: 400,
    note: 'one bad slug fails the whole array',
  },
];

export const searchRejectProbes: readonly Probe[] = [
  {
    url: searchUrl({ query: QUERY_AR, poemsCursor: '2' }),
    expect: 400,
    note: 'a page number is not a cursor',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      poemsCursor: offsetCursor(MAX_SEARCH_RESULT_COUNT - SEARCH_POEMS_PER_PAGE + 1),
    }),
    expect: 400,
    note: 'poems cursor past the result window',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      poetsCursor: offsetCursor(MAX_SEARCH_RESULT_COUNT - SEARCH_POETS_PER_PAGE + 1),
      sections: ['poets'],
    }),
    expect: 400,
    note: 'poets cursor past the result window',
  },
  {
    url: searchUrl({ query: QUERY_AR, poemsCursor: cursorOf({ after: 1 }) }),
    expect: 400,
    note: 'a cursor of another list',
  },
  {
    url: searchUrl({ query: QUERY_AR, poemsCursor: cursorOf({ offset: -20 }) }),
    expect: 400,
    note: 'negative offset',
  },
  {
    url: searchUrl({ query: QUERY_AR, extra: { poemsPage: '2' } }),
    expect: 400,
    note: 'the old page parameter is refused',
  },
  {
    url: searchUrl({ query: QUERY_AR, sections: ['banana'] }),
    expect: 400,
    note: 'unknown type',
  },
  {
    url: searchUrl({ query: QUERY_AR, sections: [...SEARCH_SECTIONS, 'poems'] }),
    expect: 'ok',
    note: 'a repeated type is harmless',
  },
  {
    url: searchUrl({ query: QUERY_AR, era: ['JAHILI'] }),
    expect: 400,
    note: 'uppercase slug rejected',
  },
  {
    url: searchUrl({ query: QUERY_AR, meter: ['meter1'] }),
    expect: 400,
    note: 'slug with digit rejected',
  },
  {
    url: searchUrl({ query: 'ا'.repeat(MAX_SEARCH_QUERY_LENGTH + 1) }),
    expect: 400,
    note: 'query past max length',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      sections: ['poets'],
      poemsCursor: offsetCursor(MAX_SEARCH_RESULT_COUNT),
    }),
    expect: 400,
    note: 'unused section cursor still validated',
  },
  {
    url: searchUrl({
      query: QUERY_AR,
      era: Array.from({ length: MAX_FILTER_VALUE_COUNT + 1 }, () => 'jahili'),
    }),
    expect: 400,
    note: 'filter values past MAX_FILTER_VALUE_COUNT',
  },
  {
    url: searchUrl({ query: QUERY_AR, era: ['-jahili'] }),
    expect: 400,
    note: 'slug with leading hyphen rejected',
  },
];
