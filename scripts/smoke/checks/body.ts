import { Result } from 'effect';

import { parseJsonObject } from '../../lib/json';

import type { Check } from '../types';

export const expectJsonObject: Check = {
  name: 'JSON object',
  run: (body, res) => {
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('json'))
      return Result.fail(`content-type is "${contentType}", expected JSON`);
    const parsed = parseJsonObject(body);
    if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
    if ('error' in parsed.success) return Result.fail('response carries a top-level `error` field');
    return Result.succeed(undefined);
  },
};

export const expectPoemResults: Check = {
  name: 'at least one poem result',
  run: (body) => {
    const parsed = parseJsonObject(body);
    if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
    const poems = parsed.success['poems'];
    const results =
      typeof poems === 'object' && poems !== null && 'data' in poems ? poems.data : null;
    if (!Array.isArray(results)) return Result.fail('poems.data is not an array');
    return results.length > 0 ? Result.succeed(undefined) : Result.fail('no poems came back');
  },
};

function listOf(value: unknown): readonly unknown[] | null {
  if (typeof value !== 'object' || value === null || !('data' in value)) return null;
  return Array.isArray(value.data) ? value.data : null;
}

export const expectSomeResults: Check = {
  name: 'some results',
  run: (body) => {
    const parsed = parseJsonObject(body);
    if (Result.isFailure(parsed))
      return body.trim() === '' ? Result.fail('body is empty') : Result.succeed(undefined);
    const lists = [parsed.success, parsed.success['poems'], parsed.success['poets']]
      .map((value) => listOf(value))
      .filter((list) => list !== null);
    if (lists.length === 0 || lists.some((list) => list.length > 0))
      return Result.succeed(undefined);
    return Result.fail('every list in the response is empty');
  },
};

function eraSlugOf(item: unknown): unknown {
  if (typeof item !== 'object' || item === null || !('era' in item)) return undefined;
  const era = item.era;
  return typeof era === 'object' && era !== null && 'slug' in era ? era.slug : undefined;
}

export const expectOnlyEra = (section: 'poems' | 'poets', era: string): Check => ({
  name: `${section} all from era ${era}`,
  run: (body) => {
    const parsed = parseJsonObject(body);
    if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
    const found = parsed.success[section];
    const items =
      typeof found === 'object' && found !== null && 'data' in found ? found.data : null;
    if (!Array.isArray(items)) return Result.fail(`${section}.data is not an array`);
    if (items.length === 0) return Result.fail(`no ${section} came back`);
    const strays = items.filter((item: unknown) => eraSlugOf(item) !== era).length;
    return strays === 0
      ? Result.succeed(undefined)
      : Result.fail(`${strays} of ${items.length} ${section} are not from era ${era}`);
  },
});

export const containsText = (needle: string): Check => ({
  name: `contains ${JSON.stringify(needle)}`,
  run: (body) =>
    body.includes(needle)
      ? Result.succeed(undefined)
      : Result.fail(`body lacks ${JSON.stringify(needle)}`),
});

export const notContainsText = (needle: string): Check => ({
  name: `does not contain ${JSON.stringify(needle)}`,
  run: (body) =>
    body.includes(needle)
      ? Result.fail(`body contains ${JSON.stringify(needle)}`)
      : Result.succeed(undefined),
});

export const expectProblemJson = (code: string): Check => ({
  name: `problem+json ${code}`,
  run: (body, res) => {
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('json'))
      return Result.fail(`content-type "${contentType}" is not problem+json`);
    const parsed = parseJsonObject(body);
    if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
    if (parsed.success['code'] !== code)
      return Result.fail(`code is ${String(parsed.success['code'])}, wanted ${code}`);
    return Result.succeed(undefined);
  },
});

export const isWellFormedXml: Check = {
  name: 'well-formed XML',
  run: (body) => {
    const trimmed = body.trim();
    if (!trimmed.startsWith('<?xml'))
      return Result.fail('body does not start with an XML declaration');
    if (!trimmed.includes('<urlset') && !trimmed.includes('<sitemapindex')) {
      return Result.fail('body carries no urlset or sitemapindex element');
    }
    return Result.succeed(undefined);
  },
};

export const linksTo = (prefix: string, min = 1): Check => ({
  name: `at least ${min} link to ${prefix}`,
  run: (body) => {
    const count = body.split(`href="${prefix}`).length - 1;
    return count >= min
      ? Result.succeed(undefined)
      : Result.fail(`${count} links to ${prefix}, expected at least ${min}`);
  },
});

const DAY_MS = 86_400_000;

export function expiresBetween(now: number, soonestDays: number, latestDays: number): Check {
  return {
    name: `Expires between ${soonestDays} and ${latestDays} days away`,
    run: (body) => {
      const line = body.split('\n').find((text) => text.startsWith('Expires:'));
      const expires =
        line === undefined ? Number.NaN : Date.parse(line.slice('Expires:'.length).trim());
      if (Number.isNaN(expires)) return Result.fail('no readable Expires line');
      const days = Math.floor((expires - now) / DAY_MS);
      if (days < soonestDays) return Result.fail(`Expires is ${days} days away: renew it`);
      if (days > latestDays) return Result.fail(`Expires is ${days} days away, more than a year`);
      return Result.succeed(undefined);
    },
  };
}
