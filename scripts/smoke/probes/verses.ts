import { Result } from 'effect';

import { parseJsonObject } from '../../lib/json';
import { FIXTURE_POET, ONE_PART_VERSES_FIXTURE_POEM } from '../fixtures';
import { POEM_DETAIL, WEB } from '../target';

import type { BodyCheck, Probe } from '../types';

function expectPartsPerVerse(parts: number): BodyCheck {
  return (body): Result.Result<void, string> => {
    const parsed = parseJsonObject(body);
    if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
    const data = parsed.success['data'];
    if (data === null || typeof data !== 'object')
      return Result.fail('response has no data object');
    const { verses, verseCount } = data as Record<string, unknown>;
    if (!Array.isArray(verses)) return Result.fail('verses is not an array');
    if (verseCount !== verses.length) {
      return Result.fail(`verseCount ${String(verseCount)} differs from ${verses.length} verses`);
    }
    const wrong = verses.findIndex(
      (verse) =>
        !Array.isArray(verse) ||
        verse.length !== parts ||
        verse.some((part) => typeof part !== 'string' || part.length === 0)
    );
    return wrong === -1
      ? Result.succeed(undefined)
      : Result.fail(`verse ${wrong} is not ${parts} non-empty parts`);
  };
}

function expectVerseLayout(twoParts: boolean): BodyCheck {
  return (body): Result.Result<void, string> => {
    const start = body.indexOf('<article');
    const end = body.indexOf('</article>', start);
    if (start < 0 || end < 0) return Result.fail('the page has no poem article');
    const article = body.slice(start, end);
    if (/<p[^>]*>\s*<\/p>/.test(article)) return Result.fail('the poem shows an empty verse');
    const laidOutAsTwoParts = article.includes('text-start') && article.includes('text-end');
    if (laidOutAsTwoParts === twoParts) return Result.succeed(undefined);
    return Result.fail(
      twoParts
        ? 'verses are not laid out as two parts'
        : 'one-part verses are laid out as two parts'
    );
  };
}

const [versePoem] = FIXTURE_POET.poems;

export const verseProbes: readonly Probe[] = [
  {
    url: POEM_DETAIL(versePoem),
    expect: 'ok',
    note: 'a poem of full verses: every verse holds two parts, and verseCount counts the verses',
    check: expectPartsPerVerse(2),
  },
  {
    url: POEM_DETAIL(ONE_PART_VERSES_FIXTURE_POEM.slug),
    expect: 'ok',
    note: 'a poem stored as one-part verses: every verse holds one part, none paired with the next',
    check: expectPartsPerVerse(1),
  },
  {
    url: `${WEB}/poems/${versePoem}`,
    expect: 'ok',
    note: 'the page shows full verses as two parts with no empty verse',
    check: expectVerseLayout(true),
  },
  {
    url: `${WEB}/poems/${ONE_PART_VERSES_FIXTURE_POEM.slug}`,
    expect: 'ok',
    note: 'the page shows each one-part verse on its own, centered, with no empty verse',
    check: expectVerseLayout(false),
  },
];
