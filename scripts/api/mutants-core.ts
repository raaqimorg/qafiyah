import { dirname, join } from 'node:path';

import { Effect, FileSystem } from 'effect';

export const MUTANTS_OUTPUT = 'reports/mutants';

export const prepareMutantsOutput = (root: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    yield* fs.makeDirectory(join(root, dirname(MUTANTS_OUTPUT)), { recursive: true });
  });
