import { Result } from 'effect';

import { parseJsonObject } from '../../lib/json';
import { FIXTURE_POET, ONE_POEM_FIXTURE_POET } from '../fixtures';
import { POEM_DETAIL } from '../target';

import type { BodyCheck, Probe } from '../types';

type ExpectedNav = {
  readonly previousPoem: string | null;
  readonly nextPoem: string | null;
};

function readNavSlug(
  data: Record<string, unknown>,
  key: 'previousPoem' | 'nextPoem'
): string | null | undefined {
  if (!(key in data)) return null;
  const value = data[key];
  if (value === null) return null;
  if (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Record<string, unknown>)['slug'] === 'string'
  ) {
    return (value as Record<string, unknown>)['slug'] as string;
  }
  return undefined;
}

function expectPoemNav(expected: ExpectedNav): BodyCheck {
  return (body): Result.Result<void, string> => {
    const parsed = parseJsonObject(body);
    if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
    const data = parsed.success['data'];
    if (data === null || typeof data !== 'object')
      return Result.fail('response has no data object');
    const container = data as Record<string, unknown>;
    for (const key of ['previousPoem', 'nextPoem'] as const) {
      const actual = readNavSlug(container, key);
      const expectedSlug = expected[key];
      if (actual === undefined) {
        return Result.fail(`${key} is present but is not a valid poem reference`);
      }
      if (actual !== expectedSlug) {
        return Result.fail(
          `expected ${key} slug ${JSON.stringify(expectedSlug)}, got ${JSON.stringify(actual)}`
        );
      }
    }
    return Result.succeed(undefined);
  };
}

const [first, second, middle, fourth, last] = FIXTURE_POET.poems;
const [onlyPoem] = ONE_POEM_FIXTURE_POET.poems;

export const poemNavProbes: readonly Probe[] = [
  {
    url: POEM_DETAIL(first),
    expect: 'ok',
    note: 'first poem by id for a multi-poem poet: no previous poem, has a next poem',
    check: expectPoemNav({ previousPoem: null, nextPoem: second }),
  },
  {
    url: POEM_DETAIL(middle),
    expect: 'ok',
    note: 'a middle poem: both a previous and a next poem',
    check: expectPoemNav({ previousPoem: second, nextPoem: fourth }),
  },
  {
    url: POEM_DETAIL(last),
    expect: 'ok',
    note: 'last poem by id for a multi-poem poet: has a previous poem, no next poem',
    check: expectPoemNav({ previousPoem: fourth, nextPoem: null }),
  },
  {
    url: POEM_DETAIL(onlyPoem),
    expect: 'ok',
    note: 'a poet with exactly one poem: neither a previous nor a next poem',
    check: expectPoemNav({ previousPoem: null, nextPoem: null }),
  },
];
