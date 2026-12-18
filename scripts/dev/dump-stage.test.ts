import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BunServices } from '@effect/platform-bun';
import { Effect } from 'effect';

import { dumpChoice, holdsDump } from './dump-stage';

const holds = (dir: string) =>
  Effect.runPromise(holdsDump(dir).pipe(Effect.provide(BunServices.layer)));

describe('dumpChoice', () => {
  test('picks the sample when no dump is asked for', () => {
    expect(dumpChoice(undefined)).toEqual({ kind: 'sample' });
  });

  test('picks the full dump folder', () => {
    expect(dumpChoice('0046_15_10_2026')).toEqual({
      kind: 'full',
      folder: '0046_15_10_2026',
    });
  });

  test('picks the sample when the folder names it', () => {
    expect(dumpChoice('0000_default')).toEqual({ kind: 'sample' });
  });

  test('refuses a flag in place of the folder', () => {
    expect(dumpChoice('--verbose').kind).toBe('invalid');
  });

  test('refuses a name that is not a dump folder', () => {
    expect(dumpChoice('../secrets').kind).toBe('invalid');
  });
});

describe('holdsDump', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'dump-stage-test-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('finds a whole dump', async () => {
    await Bun.write(join(dir, 'qafiyah_public_20261015_040335.dump'), '');
    expect(await holds(dir)).toBe(true);
  });

  test('finds a split dump', async () => {
    await Bun.write(join(dir, 'qafiyah_public_20260923_102453.dump.part-aa'), '');
    expect(await holds(dir)).toBe(true);
  });

  test('finds nothing in a folder without a dump, or in a missing folder', async () => {
    await Bun.write(join(dir, 'CHANGES.md'), '');
    expect(await holds(dir)).toBe(false);
    expect(await holds(join(dir, 'missing'))).toBe(false);
  });
});
