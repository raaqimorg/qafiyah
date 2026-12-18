import { Result } from 'effect';

import { expectProblemJson, isWellFormedXml } from '../checks/body';
import { headerIncludes } from '../checks/headers';
import { isNoStore, isStatus } from '../checks/status';
import { FIXTURE_POET, WORD_ENDING_FIXTURE } from '../fixtures';
import { ALL_SURFACES } from '../surfaces';
import { API, WEB } from '../target';

import type { Check, Probe } from '../types';

const [FIXTURE_POEM] = FIXTURE_POET.poems;

const isEnglishPage: Check = {
  name: 'html lang en, dir ltr',
  run: (body) =>
    /<html[^>]*\blang="en"[^>]*\bdir="ltr"/.test(body)
      ? Result.succeed(undefined)
      : Result.fail('the page is not marked lang="en" dir="ltr"'),
};

const ENGLISH_PAGES = [
  '',
  '/about',
  '/developers',
  '/sponsorship',
  '/terms',
  '/privacy',
  '/eras',
  '/meters',
  '/rhymes',
  '/themes',
  '/collections',
  '/eras/jahili',
  '/meters/albasit',
  '/rhymes/meem',
  '/themes/almutafarriqat',
  '/collections/almuallaqat',
  '/feelings',
  '/feelings/alhuzn',
  '/words',
  `/words/${WORD_ENDING_FIXTURE.slug}`,
  '/poets',
  `/poets/${FIXTURE_POET.slug}`,
  `/poems/${FIXTURE_POEM}`,
] as const;

const ENGLISH_SITEMAPS = ['pages', 'poets', 'words', 'poems/1'] as const;

const english = (probe: Omit<Probe, 'surfaces' | 'locale'>): Probe => ({
  ...probe,
  surfaces: ALL_SURFACES,
  locale: 'en',
});

export const localeProbes: readonly Probe[] = [
  ...ENGLISH_PAGES.map((path) =>
    english({
      url: `${WEB}/en${path}`,
      note: `English page /en${path}`,
      expect: 'ok',
      checks: [isEnglishPage],
    })
  ),
  english({
    url: `${WEB}/en/login`,
    note: 'English login is 200 and uncacheable',
    expect: 'ok',
    checks: [isEnglishPage, isNoStore],
  }),
  english({
    url: `${WEB}/en/account`,
    note: 'English account redirects to the English login',
    redirect: 'manual',
    checks: [isStatus(302), headerIncludes('Location', '/en/login'), isNoStore],
  }),
  english({
    url: `${WEB}/en/poems/random`,
    note: 'English random poem redirects to an English poem',
    redirect: 'manual',
    checks: [isStatus(302), headerIncludes('Location', '/en/poems/')],
  }),
  english({
    url: `${WEB}/en/does-not-exist`,
    note: 'an unknown English path maps to 404',
    expect: 'not-found',
  }),
  english({
    url: `${WEB}/en/`,
    note: 'the English home with a trailing slash: 404 on the dev server, the home behind the gateway',
    expect: 'not-found',
    expectOn: { stack: 200, prod: 200 },
  }),
  english({
    url: `${API}/v1/poems/${FIXTURE_POEM}?locale=en`,
    note: 'the API answers a poem in English, with Content-Language en',
    expect: 'ok',
    checks: [headerIncludes('content-type', 'json'), headerIncludes('content-language', 'en')],
  }),
  english({
    url: `${API}/v1/meters?locale=en`,
    note: 'the API answers a term list in English, with Content-Language en',
    expect: 'ok',
    checks: [headerIncludes('content-type', 'json'), headerIncludes('content-language', 'en')],
  }),
  ...ENGLISH_SITEMAPS.map((name) =>
    english({
      url: `${WEB}/sitemap/en/${name}.xml`,
      note: `English sitemap ${name} is well-formed`,
      expect: 'ok',
      checks: [isWellFormedXml],
    })
  ),
  {
    url: `${API}/v1/poems/${FIXTURE_POEM}?locale=xx`,
    note: 'a well-formed locale that is not published answers the Arabic poem',
    expect: 'ok',
    checks: [headerIncludes('content-language', 'ar')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/poems/${FIXTURE_POEM}?locale=EN`,
    note: 'a malformed locale is a 400',
    checks: [isStatus(400), expectProblemJson('BAD_REQUEST')],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/poems/random?locale=en`,
    note: 'the random poem refuses a locale',
    checks: [isStatus(400)],
    surfaces: ALL_SURFACES,
  },
  {
    url: `${API}/v1/poems/count?locale=en`,
    note: 'the poem count refuses a locale',
    checks: [isStatus(400)],
    surfaces: ALL_SURFACES,
  },
];
