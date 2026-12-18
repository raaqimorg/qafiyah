import { Result } from 'effect';

import { parseJson } from '../../lib/json';
import { FIXTURE_POET, WORD_ENDING_FIXTURE } from '../fixtures';
import { ALL_SURFACES } from '../surfaces';
import { WEB } from '../target';

import type { Check, Probe } from '../types';

const TITLE_MAX = 80;
const DESC_MIN = 60;
const DESC_MAX = 320;

const RX = {
  title: /<title[^>]*>([\s\S]*?)<\/title>/i,
  desc: /<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i,
  canonical: /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i,
  hreflang:
    /<link[^>]*rel=["']alternate["'][^>]*hreflang=["']([^"']+)["'][^>]*href=["']([^"']+)["']/gi,
  lang: /<html[^>]*\blang=["']([^"']+)["']/i,
  ogImage: /<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i,
  ogType: /<meta[^>]*property=["']og:type["'][^>]*content=["']([^"']+)["']/i,
  twitterCard: /<meta[^>]*name=["']twitter:card["'][^>]*content=["']([^"']+)["']/i,
  h1: /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi,
  ld: /<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
};

function titleWithinLimit(): Check {
  return {
    name: 'title present and within limit',
    run: (body) => {
      const title = RX.title.exec(body)?.[1]?.trim();
      if (!title) return Result.fail('missing <title>');
      if (title.length > TITLE_MAX) return Result.fail(`title ${title.length} chars`);
      return Result.succeed(undefined);
    },
  };
}

function descriptionInRange(): Check {
  return {
    name: 'description within range',
    run: (body) => {
      const desc = RX.desc.exec(body)?.[1]?.trim();
      if (!desc) return Result.fail('missing <meta description>');
      if (desc.length < DESC_MIN || desc.length > DESC_MAX) {
        return Result.fail(`description length ${desc.length} not in [${DESC_MIN},${DESC_MAX}]`);
      }
      return Result.succeed(undefined);
    },
  };
}

const hasCanonical: Check = {
  name: 'canonical present',
  run: (body) =>
    RX.canonical.test(body) ? Result.succeed(undefined) : Result.fail('missing canonical'),
};

const selfReferencingHreflang: Check = {
  name: 'self-referencing hreflang, and x-default',
  run: (body) => {
    const lang = RX.lang.exec(body)?.[1];
    const canonicalHref = RX.canonical.exec(body)?.[1]?.trim();
    const alternates = new Map(
      [...body.matchAll(RX.hreflang)].map((match) => [match[1], match[2]?.trim()] as const)
    );
    if (lang === undefined) return Result.fail('missing <html lang>');
    if (!alternates.has('x-default')) return Result.fail('missing hreflang x-default');
    const own = alternates.get(lang);
    if (own === undefined) return Result.fail(`missing hreflang for the page's own lang ${lang}`);
    return own === canonicalHref
      ? Result.succeed(undefined)
      : Result.fail(`hreflang ${lang} href "${own}" does not match canonical`);
  },
};

const hasOgTags: Check = {
  name: 'open graph tags present',
  run: (body) => {
    if (!RX.ogImage.test(body)) return Result.fail('missing og:image');
    if (!RX.ogType.test(body)) return Result.fail('missing og:type');
    return Result.succeed(undefined);
  },
};

function twitterCardIs(expected: string): Check {
  return {
    name: `twitter:card ${expected}`,
    run: (body) => {
      const card = RX.twitterCard.exec(body)?.[1]?.trim();
      return card === expected
        ? Result.succeed(undefined)
        : Result.fail(`twitter:card is "${card ?? 'missing'}", wanted ${expected}`);
    },
  };
}

const exactlyOneH1: Check = {
  name: 'exactly one h1',
  run: (body) => {
    const count = [...body.matchAll(RX.h1)].length;
    return count === 1 ? Result.succeed(undefined) : Result.fail(`expected 1 <h1>, got ${count}`);
  },
};

const jsonLdParses: Check = {
  name: 'json-ld parses',
  run: (body) => {
    const invalid = [...body.matchAll(RX.ld)]
      .map((match) => parseJson(match[1] ?? ''))
      .find((parsed) => Result.isFailure(parsed));
    return invalid !== undefined && Result.isFailure(invalid)
      ? Result.fail(`invalid JSON-LD (${invalid.failure})`)
      : Result.succeed(undefined);
  },
};

function jsonLdHasTypes(expected: readonly string[]): Check {
  return {
    name: `json-ld has ${expected.join(', ')}`,
    run: (body) => {
      const found = new Set<string>();
      for (const match of body.matchAll(RX.ld)) {
        const decoded = parseJson(match[1] ?? '');
        if (Result.isFailure(decoded)) return Result.fail('invalid JSON-LD');
        const parsed = decoded.success;
        if (parsed !== null && typeof parsed === 'object' && '@type' in parsed) {
          const typeValue = parsed['@type'];
          if (typeof typeValue === 'string') found.add(typeValue);
        }
      }
      for (const type of expected) {
        if (!found.has(type)) return Result.fail(`missing JSON-LD @type "${type}"`);
      }
      return Result.succeed(undefined);
    },
  };
}

const [FIXTURE_POEM] = FIXTURE_POET.poems;

const TERM_PAGES = [
  '/eras/jahili',
  '/meters/albasit',
  '/rhymes/meem',
  '/themes/almutafarriqat',
  '/collections/almuallaqat',
] as const;

const EXPECTED_JSON_LD_TYPES: Readonly<Record<string, readonly string[]>> = {
  '/': ['WebSite', 'Organization'],
  '/poets': ['CollectionPage', 'BreadcrumbList'],
  '/feelings': ['CollectionPage', 'BreadcrumbList'],
  '/feelings/alhuzn': ['CollectionPage', 'BreadcrumbList'],
  '/words': ['CollectionPage', 'BreadcrumbList'],
  [`/words/${WORD_ENDING_FIXTURE.slug}`]: ['CollectionPage', 'BreadcrumbList'],
  '/about': ['Organization', 'BreadcrumbList'],
  '/developers': ['BreadcrumbList'],
  '/privacy': ['BreadcrumbList'],
  '/terms': ['BreadcrumbList'],
  ...Object.fromEntries(TERM_PAGES.map((path) => [path, ['CollectionPage', 'BreadcrumbList']])),
  [`/poets/${FIXTURE_POET.slug}`]: ['Person', 'ItemList', 'BreadcrumbList'],
  [`/poems/${FIXTURE_POEM}`]: ['CreativeWork', 'BreadcrumbList'],
};

const TWITTER_CARD = 'summary';

const paths = [
  '/',
  '/eras',
  '/meters',
  '/rhymes',
  '/themes',
  '/collections',
  ...TERM_PAGES,
  '/feelings',
  '/feelings/alhuzn',
  '/words',
  `/words/${WORD_ENDING_FIXTURE.slug}`,
  '/poets',
  `/poets/${FIXTURE_POET.slug}`,
  `/poems/${FIXTURE_POEM}`,
  '/about',
  '/developers',
  '/privacy',
  '/terms',
  '/404',
];

const ENGLISH_PATHS = ['', `/poems/${FIXTURE_POEM}`, `/poets/${FIXTURE_POET.slug}`, '/eras/jahili'];

function checksFor(path: string): readonly Check[] {
  const is404 = path === '/404';
  const expectedTypes = EXPECTED_JSON_LD_TYPES[path];
  const base: Check[] = [titleWithinLimit(), jsonLdParses];
  if (is404) {
    return expectedTypes ? [...base, jsonLdHasTypes(expectedTypes)] : base;
  }
  return [
    ...base,
    descriptionInRange(),
    hasCanonical,
    selfReferencingHreflang,
    hasOgTags,
    twitterCardIs(TWITTER_CARD),
    exactlyOneH1,
    ...(expectedTypes ? [jsonLdHasTypes(expectedTypes)] : []),
  ];
}

export const seoProbes: readonly Probe[] = [
  ...paths.map((path): Probe => ({
    url: `${WEB}${path}`,
    note: `seo shape for ${path}`,
    expect: path === '/404' ? 'not-found' : 'ok',
    checks: checksFor(path),
    surfaces: ALL_SURFACES,
  })),
  ...ENGLISH_PATHS.map((path): Probe => ({
    url: `${WEB}/en${path}`,
    note: `seo shape for /en${path}`,
    expect: 'ok',
    checks: checksFor(path === '' ? '/' : path),
    surfaces: ALL_SURFACES,
    locale: 'en',
  })),
];
