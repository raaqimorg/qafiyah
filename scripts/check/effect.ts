#!/usr/bin/env bun

import { Effect, FileSystem } from 'effect';

import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';
import { listUnignoredFiles } from '../lib/tracked-files';

import { findViolations } from './effect-rules';

const RULE = [
  'Every script runs inside Effect (docs/exceptions.md, "Scripts run on Effect").',
  'An entry point starts with #!/usr/bin/env bun and calls runScript once.',
];

runScript(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const files = (yield* listUnignoredFiles).filter(
      (path) => path.startsWith('scripts/') && path.endsWith('.ts') && !path.endsWith('.d.ts')
    );
    const lines = yield* Effect.forEach(files, (path) =>
      fs
        .readFileString(`${ROOT}/${path}`)
        .pipe(
          Effect.map((text) =>
            findViolations(path, text).map(
              (violation) => `${path}:${violation.line} ${violation.rule}`
            )
          )
        )
    );
    const all = lines.flat();
    if (all.length > 0) {
      return yield* new CheckFailed({
        message: [
          'Scripts that escape Effect:',
          '',
          ...all.map((line) => `  ${line}`),
          '',
          ...RULE,
        ].join('\n'),
      });
    }
    yield* Effect.log(`effect check passed: ${files.length} files.`);
  })
);
