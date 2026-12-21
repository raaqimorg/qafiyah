#!/usr/bin/env bun

import { join } from 'node:path';

import { Console, Effect, FileSystem } from 'effect';
import { Command, Flag } from 'effect/cli';

import { run } from '../lib/command';
import { queryDevDb } from '../lib/dev-db';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { EVAL_FLAGS, learnsClassicalWords, METER_MODES, poemsSql } from './meter-export';

import type { MeterMode } from './meter-export';

const DIR = 'reports/corpus/meters';

const exportPoems = (mode: MeterMode) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = join(DIR, `${mode}.jsonl`);
    yield* fs.writeFileString(join(ROOT, path), yield* queryDevDb(poemsSql(mode)));
    return path;
  });

const evaluateMeters = Command.make(
  'evaluate-meters',
  {
    mode: Flag.Literals('mode', METER_MODES).pipe(
      Flag.withDescription('Which poems to scan, and which report to write'),
      Flag.withDefault('classical' as const)
    ),
  },
  Effect.fn(function* ({ mode }) {
    const fs = yield* FileSystem.FileSystem;
    yield* fs.makeDirectory(join(ROOT, DIR), { recursive: true });
    const input = yield* exportPoems(mode);
    const learn = learnsClassicalWords(mode) ? ['--learn', yield* exportPoems('classical')] : [];
    const out = join(DIR, mode);
    yield* run([
      'cargo',
      'run',
      '--quiet',
      '--release',
      '-p',
      'qafiyah-prosody',
      '--bin',
      'prosody-eval',
      '--',
      '--input',
      input,
      '--out',
      out,
      ...learn,
      ...EVAL_FLAGS[mode],
    ]);
    yield* Console.log(`wrote ${out}`);
  })
);

runScript(Command.run(evaluateMeters, { version: '1' }));
