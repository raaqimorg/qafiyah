#!/usr/bin/env bun

import { join } from 'node:path';

import { Console, Effect, FileSystem, Result } from 'effect';

import { queryDevDb } from '../lib/dev-db';
import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { DERIVED_METERS_SQL, parseDerivedMeters } from './meter-derive';

const DIR = 'reports/corpus/meters';

runScript(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const derived = parseDerivedMeters(yield* queryDevDb(DERIVED_METERS_SQL));
    if (Result.isFailure(derived)) return yield* new CheckFailed({ message: derived.failure });
    const rows = derived.success;
    yield* fs.makeDirectory(join(ROOT, DIR), { recursive: true });
    const out = join(DIR, 'derived.tsv');
    const lines = rows.map((row) => [row.slug, row.meter, row.source, row.evidence].join('\t'));
    yield* fs.writeFileString(
      join(ROOT, out),
      `${['slug\tmeter\tsource\tevidence', ...lines].join('\n')}\n`
    );
    for (const source of new Set(rows.map((row) => row.source))) {
      const count = rows.filter((row) => row.source === source).length;
      yield* Console.log(`${source}: ${count}`);
    }
    yield* Console.log(`wrote ${out}`);
  })
);
