import { ar, BIDI_OVERRIDE, cursorOf, POET_QUERY_AR, QUERY_AR } from '../checks';
import { containsText, linksTo } from '../checks/body';
import { FIXTURE_POET, WORD_ENDING_FIXTURE } from '../fixtures';
import { WEB } from '../target';

import type { Probe } from '../types';

const listing = (url: string, note: string, prefix: string): Probe => ({
  url,
  expect: 'ok',
  note,
  checks: [linksTo(prefix)],
});

export const pageProbes: readonly Probe[] = [
  { url: `${WEB}/`, expect: 'ok', note: 'homepage shell' },
  listing(`${WEB}/meters`, 'meters index links its meters', '/meters/'),
  listing(`${WEB}/eras`, 'eras index links its eras', '/eras/'),
  listing(`${WEB}/rhymes`, 'rhymes index links its rhymes', '/rhymes/'),
  listing(`${WEB}/collections`, 'collections index links its collections', '/collections/'),
  listing(`${WEB}/meters/albasit`, 'meter detail lists poems', '/poems/'),
  listing(`${WEB}/eras/jahili`, 'era detail lists poems', '/poems/'),
  listing(`${WEB}/rhymes/meem`, 'rhyme detail lists poems', '/poems/'),
  listing(`${WEB}/themes`, 'themes index links its themes', '/themes/'),
  listing(`${WEB}/themes/almutafarriqat`, 'theme detail lists poems', '/poems/'),
  listing(`${WEB}/feelings`, 'feelings wheel links its feelings', '/feelings/'),
  listing(`${WEB}/feelings/alhuzn`, 'feeling detail lists verses of poems', '/poems/'),
  listing(`${WEB}/words`, 'word endings index links its endings', '/words/'),
  listing(
    `${WEB}/words/${WORD_ENDING_FIXTURE.slug}`,
    'word ending detail links its words',
    '/words/'
  ),
  listing(`${WEB}/collections/almuallaqat`, 'collection detail lists poems', '/poems/'),
  {
    url: `${WEB}/poets/${FIXTURE_POET.slug}`,
    expect: 'ok',
    note: 'poet detail links every poem of the poet',
    checks: FIXTURE_POET.poems.map((slug) => linksTo(`/poems/${slug}"`)),
  },
  { url: `${WEB}/terms`, expect: 'ok', note: 'terms of use' },
];

const AFTER_TOP_POET = cursorOf({ after: { poemCount: 1_000_000, nameSort: '', id: 0 } });
const BEFORE_TOP_POET = cursorOf({ before: { poemCount: 1_000_000, nameSort: '', id: 0 } });
const AFTER_LAST_POET = cursorOf({ after: { poemCount: -1, nameSort: '', id: 0 } });
const AFTER_LAST_ID = cursorOf({ after: 2_147_483_647 });

export const poetsSsrProbes: readonly Probe[] = [
  {
    url: `${WEB}/poets`,
    expect: 'ok',
    checks: [containsText('/poets?cursor='), linksTo('/poets/')],
    note: 'all poets, linking poets and the next page by cursor',
  },
  { url: `${WEB}/poets?cursor=${AFTER_TOP_POET}`, expect: 'ok', note: 'a cursor page' },
  { url: `${WEB}/poets?page=2`, expect: 'ok', note: 'an old page link lands on the list' },
  { url: `${WEB}/poets?era=jahili`, expect: 'ok', note: 'era filter' },
  { url: `${WEB}/poets?era=jahili&cursor=${AFTER_TOP_POET}`, expect: 'ok', note: 'era + cursor' },
  { url: `${WEB}/poets?q=${ar(POET_QUERY_AR)}`, expect: 'ok', note: 'name search' },
  { url: `${WEB}/poets?era=jahili&q=${ar(QUERY_AR)}`, expect: 'ok', note: 'era + query combo' },
  { url: `${WEB}/poets?q=${ar('zzz')}`, expect: 'ok', note: 'non-Arabic query sanitized to empty' },
  { url: `${WEB}/poets?q=${ar('   ')}`, expect: 'ok', note: 'whitespace-only query' },
  { url: `${WEB}/poets?cursor=2`, expect: 'not-found', note: 'a page number is not a cursor' },
  {
    url: `${WEB}/poets?cursor=${AFTER_LAST_ID}`,
    expect: 'not-found',
    note: 'a poems cursor on the poets list',
  },
  {
    url: `${WEB}/poets?cursor=${BEFORE_TOP_POET}`,
    expect: 'not-found',
    note: 'a cursor before the first page',
  },
  {
    url: `${WEB}/poets?era=jahili&cursor=${AFTER_LAST_POET}`,
    expect: 'not-found',
    note: 'a cursor past the filtered last page',
  },
  { url: `${WEB}/poets?era=nope`, expect: 'not-found', note: 'unknown era slug' },
  {
    url: `${WEB}/poets?era=JAHILI`,
    expect: 'not-found',
    note: 'uppercase era rejected by SSR list',
  },
  {
    url: `${WEB}/poets?cursor=${AFTER_TOP_POET}&cursor=x`,
    expect: 200,
    note: 'duplicated cursor param (SSR)',
  },
  { url: `${WEB}/poets?cursor=${'A'.repeat(2048)}`, expect: 404, note: 'oversized cursor' },
  { url: `${WEB}/poets?era=jahili&era=abbasi`, expect: 200, note: 'duplicated era param' },
  { url: `${WEB}/poets?cursor[]=x`, expect: 200, note: 'array-shaped scalar cursor' },
  {
    url: `${WEB}/poets?q=${ar(BIDI_OVERRIDE)}`,
    expect: 200,
    note: 'bidi-override in SSR name search',
  },
];

export const detailBoundaryProbes: readonly Probe[] = [
  { url: `${WEB}/poems/abc`, expect: 'not-found', note: 'poem slug wrong length (not 4)' },
  { url: `${WEB}/poems/ab1d`, expect: 'not-found', note: 'poem slug with non-letter' },
  { url: `${WEB}/meters/ALBASIT`, expect: 'not-found', note: 'uppercase taxonomy slug rejected' },
  { url: `${WEB}/themes/zzz`, expect: 'not-found', note: 'well-formed but absent taxonomy slug' },
  { url: `${WEB}/feelings/zzz`, expect: 'not-found', note: 'well-formed but absent feeling slug' },
  {
    url: `${WEB}/feelings/alhuzn?cursor=${AFTER_LAST_ID}`,
    expect: 'not-found',
    note: 'feeling cursor past last',
  },
  {
    url: `${WEB}/words/ZzZz`,
    expect: 'not-found',
    note: 'well-formed but absent word ending slug',
  },
  {
    url: `${WEB}/words/${WORD_ENDING_FIXTURE.slug}?cursor=${AFTER_LAST_ID}`,
    expect: 'not-found',
    note: 'word ending cursor past last',
  },
  {
    url: `${WEB}/collections/almuallaqat?cursor=${AFTER_LAST_ID}`,
    expect: 'not-found',
    note: 'term cursor past last',
  },
  { url: `${WEB}/poems/${ar('حبيب')}`, expect: 'not-found', note: 'non-ASCII poem slug' },
  {
    url: `${WEB}/poems/${'a'.repeat(8000)}`,
    expect: 404,
    devOnly: true,
    note: 'absurdly long slug (URL/header limits, no 500)',
  },
  {
    url: `${WEB}/poets/%2e%2e/%2e%2e/%2e%2e/etc/passwd`,
    expect: 404,
    note: 'encoded path traversal does not escape',
    pathAsIs: true,
    expectOn: { stack: 400, prod: [400, 403] },
  },
  {
    url: `${WEB}//poets`,
    expect: 404,
    note: 'leading double-slash path',
    pathAsIs: true,
    expectOn: { stack: 400, prod: 400 },
  },
  { url: `${WEB}/POETS`, expect: 404, note: 'uppercased route (case-sensitive)' },
];
