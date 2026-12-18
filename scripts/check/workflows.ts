#!/usr/bin/env bun

import { Effect } from 'effect';

import { runExternalLinter } from '../lib/external-linter';
import { runScript } from '../lib/run-script';
import { listTrackedFiles } from '../lib/tracked-files';

const isWorkflow = (path: string): boolean =>
  path.startsWith('.github/workflows/') && (path.endsWith('.yml') || path.endsWith('.yaml'));

runScript(
  Effect.gen(function* () {
    const tracked = yield* listTrackedFiles;
    yield* runExternalLinter({
      tool: 'actionlint',
      args: [],
      files: tracked.filter((path) => isWorkflow(path)),
      installHint: 'brew install actionlint',
    });
  })
);
