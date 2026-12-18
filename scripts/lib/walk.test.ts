import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BunServices } from '@effect/platform-bun';
import { Effect } from 'effect';

import { toPosixPath, walkFiles } from './walk';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'walk-test-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('walkFiles', () => {
  test('returns nothing for a folder that does not exist', async () => {
    expect(
      await Effect.runPromise(
        walkFiles(join(dir, 'missing')).pipe(Effect.provide(BunServices.layer))
      )
    ).toEqual([]);
  });

  test('skips the ignored folders, such as node_modules', async () => {
    await Bun.write(join(dir, 'apps/web/main.ts'), '');
    await Bun.write(join(dir, 'apps/web/node_modules/astro/index.ts'), '');

    expect(await Effect.runPromise(walkFiles(dir).pipe(Effect.provide(BunServices.layer)))).toEqual(
      [join(dir, 'apps/web/main.ts')]
    );
  });
});

describe('toPosixPath', () => {
  test('turns a Windows path into a path with forward slashes', () => {
    expect(toPosixPath('apps\\api\\migrations\\0001_accounts', '\\')).toBe(
      'apps/api/migrations/0001_accounts'
    );
  });

  test('leaves a POSIX path as it is', () => {
    expect(toPosixPath('scripts/check/constants.ts', '/')).toBe('scripts/check/constants.ts');
  });
});
