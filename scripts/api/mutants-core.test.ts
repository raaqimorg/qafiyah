import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BunServices } from '@effect/platform-bun';
import { Effect } from 'effect';

import { prepareMutantsOutput } from './mutants-core';

let root = '';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'mutants-core-test-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('prepareMutantsOutput', () => {
  test('creates the reports folder before cargo-mutants writes its output', async () => {
    await Effect.runPromise(prepareMutantsOutput(root).pipe(Effect.provide(BunServices.layer)));

    expect((await stat(join(root, 'reports'))).isDirectory()).toBe(true);
  });
});
