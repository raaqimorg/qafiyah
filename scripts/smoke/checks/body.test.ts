import { describe, expect, test } from 'bun:test';

import { Result } from 'effect';

import { expiresBetween } from './body';

const NOW = Date.parse('2026-12-19T00:00:00.000Z');
const check = expiresBetween(NOW, 30, 366);
const run = (body: string) => check.run(body, new Response(body));

describe('expiresBetween', () => {
  test('reads an Expires line that has a space after the colon', () => {
    expect(Result.isSuccess(run('Contact: x\nExpires: 2027-12-01T00:00:00.000Z\n'))).toBe(true);
  });

  test('fails an Expires date less than 30 days away', () => {
    expect(Result.isFailure(run('Expires: 2027-01-01T00:00:00.000Z\n'))).toBe(true);
  });

  test('fails an Expires date more than a year away', () => {
    expect(Result.isFailure(run('Expires: 9999-12-31T23:59:59.000Z\n'))).toBe(true);
  });

  test('fails a body without an Expires line', () => {
    expect(Result.isFailure(run('Contact: x\n'))).toBe(true);
  });
});
