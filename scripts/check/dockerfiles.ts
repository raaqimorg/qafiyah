#!/usr/bin/env bun

import { basename } from 'node:path';

import { Effect } from 'effect';

import { runExternalLinter } from '../lib/external-linter';
import { runScript } from '../lib/run-script';
import { listTrackedFiles } from '../lib/tracked-files';

const isDockerfile = (path: string): boolean => {
  const name = basename(path);
  return name === 'Dockerfile' || name.startsWith('Dockerfile.') || name.endsWith('.Dockerfile');
};

runScript(
  Effect.gen(function* () {
    const tracked = yield* listTrackedFiles;
    yield* runExternalLinter({
      tool: 'hadolint',
      args: [],
      files: tracked.filter((path) => isDockerfile(path)),
      installHint: 'brew install hadolint',
    });
  })
);
