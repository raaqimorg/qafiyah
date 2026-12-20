import { MAX_SEARCH_RESULT_COUNT } from '@qafiyah/config';

import llmsApi from '../../../well-known/llms.api.md' with { type: 'text' };
import { offsetCursor } from '../checks';
import { expectJsonObject, expectProblemJson, expectSomeResults } from '../checks/body';
import { headerIncludes } from '../checks/headers';
import { isStatus } from '../checks/status';
import { FIXTURE_POET } from '../fixtures';
import { ALL_SURFACES } from '../surfaces';
import { API } from '../target';

import type { Probe } from '../types';

const LLMS_LINK = /\]\(\{API_V1_URL\}(\/[^)]*)\)/g;

const list = (path: string, note: string): Probe => ({
  url: `${API}/v1${path}`,
  note,
  expect: 'ok',
  checks: [expectJsonObject],
  surfaces: ALL_SURFACES,
});

const documented = (path: string, note: string): Probe =>
  path.startsWith('/go/')
    ? {
        url: `${API}/v1${path}`,
        note,
        redirect: 'manual',
        checks: [isStatus(302)],
        surfaces: ALL_SURFACES,
      }
    : {
        url: `${API}/v1${path}`,
        note,
        expect: 'ok',
        checks: [expectSomeResults],
        surfaces: ALL_SURFACES,
      };

const ABSENT_SLUG = 'z'.repeat(4);

const SHORT_LINKS = [
  ['x', 'https://x.com/'],
  ['telegram', 'https://t.me/'],
  ['github', 'https://github.com/'],
  ['raaqim', 'https://raaqim.org'],
] as const;

const llmsLinks = [
  ...new Set(
    [...llmsApi.matchAll(LLMS_LINK)].flatMap((link) => (link[1] === undefined ? [] : [link[1]]))
  ),
];

export const apiContractProbes: readonly Probe[] = [
  list('/poems', 'poems list'),
  list('/poems/count', 'poems count'),
  list('/poets', 'poets list'),
  list('/poets/slugs', 'poets slugs'),
  list('/eras', 'eras list'),
  list('/meters', 'meters list, the developers page example'),
  list('/rhymes', 'rhymes list'),
  list('/themes', 'themes list'),
  list('/feelings', 'feelings list'),
  list('/word-endings', 'word endings list'),
  list('/collections', 'collections list'),
  list('/poem-types', 'poem types list'),
  {
    url: `${API}/v1/poems/not-a-real-slug`,
    note: 'malformed poem slug is 400',
    checks: [expectProblemJson('BAD_REQUEST')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/poems?cursor=0`,
    note: 'a cursor no page gave out is 400',
    checks: [expectProblemJson('BAD_REQUEST')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/search?query=%D8%AD%D8%A8&poemsCursor=${offsetCursor(MAX_SEARCH_RESULT_COUNT)}`,
    note: 'search cursor past window is 400',
    checks: [expectProblemJson('BAD_REQUEST')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/search?query=%D8%AD%D8%A8&exact=`,
    note: 'an empty exact flag is 400',
    checks: [isStatus(400), expectProblemJson('BAD_REQUEST')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/poems/${ABSENT_SLUG}`,
    note: 'a well-formed poem slug that no poem has is 404',
    checks: [isStatus(404), expectProblemJson('NOT_FOUND')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/poets/${ABSENT_SLUG}`,
    note: 'a well-formed poet slug that no poet has is 404',
    checks: [isStatus(404), expectProblemJson('NOT_FOUND')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/meters/${ABSENT_SLUG}`,
    note: 'a well-formed term slug that no term has is 404',
    checks: [isStatus(404), expectProblemJson('NOT_FOUND')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/does-not-exist`,
    note: 'an unknown API path is a 404 problem',
    checks: [isStatus(404), expectProblemJson('NOT_FOUND')],
    surfaces: ALL_SURFACES,
  },
  ...SHORT_LINKS.map(([name, target]): Probe => ({
    url: `${API}/v1/go/${name}`,
    note: `short link ${name} redirects to ${target}`,
    redirect: 'manual',
    checks: [isStatus(302), headerIncludes('Location', target)],
    surfaces: ALL_SURFACES,
  })),
  {
    url: `${API}/v1/go/x-share?path=/poems/${FIXTURE_POET.poems[0]}`,
    note: 'the share link redirects to the X share intent for a poem',
    redirect: 'manual',
    checks: [isStatus(302), headerIncludes('Location', 'https://x.com/intent/tweet?url=')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/go/x-share?path=//example.com/poems/${FIXTURE_POET.poems[0]}`,
    note: 'the share link refuses a path that leaves the site',
    checks: [isStatus(400), expectProblemJson('BAD_REQUEST')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/go/x-share?path=${encodeURIComponent(`/poems/${FIXTURE_POET.poems[0]} x`)}`,
    note: 'the share link refuses a poem path that is not a four-letter slug',
    checks: [isStatus(400), expectProblemJson('BAD_REQUEST')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/poems/random?option=slug`,
    note: 'a random poem slug',
    expect: 'ok',
    checks: [headerIncludes('content-type', 'text/plain')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/poems/random?option=nope`,
    note: 'an unknown random poem option is 400',
    checks: [isStatus(400)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/favicon.ico`,
    note: 'the api host serves its favicon',
    host: 'api',
    expect: 'ok',
    checks: [headerIncludes('content-type', 'image/')],
    surfaces: ALL_SURFACES,
  },
  documented('/poems/random?option=shareText', 'README example: a random share text'),
  ...llmsLinks.map((path) => documented(path, `llms.txt link ${path}`)),
];
