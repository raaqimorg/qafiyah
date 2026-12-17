import { readFileSync } from 'node:fs';

import { MAX_SEARCH_RESULT_COUNT } from '@qafiyah/config';

import { ROOT } from '../../lib/root';
import { offsetCursor } from '../checks';
import { expectJsonObject, expectProblemJson, expectSomeResults } from '../checks/body';
import { isStatus } from '../checks/status';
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

const llmsLinks = [
  ...new Set(
    [...readFileSync(`${ROOT}/well-known/llms.api.md`, 'utf8').matchAll(LLMS_LINK)].flatMap(
      (link) => (link[1] === undefined ? [] : [link[1]])
    )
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
  list('/poem-types', 'verse forms list'),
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
  documented('/poems/random?option=shareText', 'README example: a random share text'),
  ...llmsLinks.map((path) => documented(path, `llms.txt link ${path}`)),
];
