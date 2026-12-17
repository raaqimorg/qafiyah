#!/usr/bin/env bun

import { join, relative } from 'node:path';

import { Effect, FileSystem } from 'effect';

import { extractSpecifiers, lineAt } from '../lib/imports';
import { reportViolations } from '../lib/report';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';
import { walkFiles } from '../lib/walk';

const SCAN_ROOTS = ['apps'];

runScript(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const files = (yield* Effect.forEach(SCAN_ROOTS, (scanRoot) =>
      walkFiles(join(ROOT, scanRoot))
    )).flat();
    const lines = yield* Effect.forEach(files, (file) =>
      fs
        .readFileString(file)
        .pipe(
          Effect.map((content) =>
            [...extractSpecifiers(content)]
              .filter(({ spec }) => spec.startsWith('../'))
              .map(
                ({ spec, index }) => `${relative(ROOT, file)}:${lineAt(content, index)}  "${spec}"`
              )
          )
        )
    );
    yield* reportViolations({
      title: 'Parent-relative imports detected:',
      lines: lines.flat(),
      rule: ['Rule: no "../" imports. Use sibling "./" imports or the "@/" alias in apps.'],
      ok: 'No parent-relative imports.',
    });
  })
);
