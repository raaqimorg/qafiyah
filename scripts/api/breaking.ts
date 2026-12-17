#!/usr/bin/env bun

import { join } from 'node:path';

import { Console, Effect, FileSystem } from 'effect';
import { Command, Flag } from 'effect/cli';

import { capture, run } from '../lib/command';
import { UsageError } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

const OASDIFF_IMAGE = 'tufin/oasdiff:v1.33.0';
const SPEC = 'apps/api/generated/openapi/openapi.json';

const breaking = Command.make(
  'breaking',
  {
    base: Flag.String('base').pipe(
      Flag.withDescription('The git ref to compare against'),
      Flag.withDefault('origin/main')
    ),
  },
  Effect.fn(function* ({ base }) {
    const fs = yield* FileSystem.FileSystem;
    const show = yield* capture(['git', 'show', `${base}:${SPEC}`]);
    if (show.exitCode !== 0) {
      return yield* new UsageError({
        message: `cannot read ${SPEC} at ${base}: ${show.stderr.trim()}`,
      });
    }
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: 'qafiyah-oasdiff-' });
    yield* fs.writeFileString(join(dir, 'base.json'), show.stdout);
    yield* Console.log(`breaking changes in ${SPEC} since ${base}`);
    yield* run([
      'docker',
      'run',
      '--rm',
      '--volume',
      `${dir}/base.json:/specs/base.json:ro`,
      '--volume',
      `${ROOT}/${SPEC}:/specs/revision.json:ro`,
      OASDIFF_IMAGE,
      'breaking',
      '/specs/base.json',
      '/specs/revision.json',
      '--fail-on',
      'ERR',
    ]);
  }, Effect.scoped)
);

runScript(Command.run(breaking, { version: '1' }));
