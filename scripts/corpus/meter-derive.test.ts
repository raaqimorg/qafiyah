import { expect, test } from 'bun:test';

import { Result } from 'effect';

import { DERIVED_METERS_SQL, parseDerivedMeters } from './meter-derive';

test('takes the meter of a primary for its unknown variant', () =>
  expect(DERIVED_METERS_SQL).toContain("'variant'"));

test('takes the one meter of the known poems that share a verse', () => {
  expect(DERIVED_METERS_SQL).toContain("'shared verse'");
  expect(DERIVED_METERS_SQL).toContain('HAVING count(DISTINCT k.meter) = 1');
});

test('never derives from or into a hidden poem', () =>
  expect(DERIVED_METERS_SQL.match(/NOT p\.is_hidden/g)?.length).toBeGreaterThanOrEqual(2));

test('parses psql rows into derived meters', () =>
  expect(Result.getOrThrow(parseDerivedMeters('AbCd\talkamil\tvariant\tXyZw\n'))).toEqual([
    { slug: 'AbCd', meter: 'alkamil', source: 'variant', evidence: 'XyZw' },
  ]));

test('rejects a row with a missing column', () =>
  expect(Result.isFailure(parseDerivedMeters('AbCd\talkamil\n'))).toBe(true));
