#!/usr/bin/env bun

import { extname } from 'node:path';

import { Effect, FileSystem } from 'effect';

import { runExternalLinter } from '../lib/external-linter';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';
import { listTrackedFiles } from '../lib/tracked-files';

const SHELL_SHEBANG = /^#!\s*\/(?:usr\/)?bin\/(?:env\s+)?(?:ba|da)?sh\b/;

const isShellScript = Effect.fn('isShellScript')(function* (path: string) {
  if (path.endsWith('.sh')) return true;
  if (extname(path) !== '') return false;
  const fs = yield* FileSystem.FileSystem;
  const text = yield* fs.readFileString(`${ROOT}/${path}`);
  return SHELL_SHEBANG.test(text.slice(0, 64));
});

runScript(
  Effect.gen(function* () {
    const tracked = yield* listTrackedFiles;
    const files = yield* Effect.filter(tracked, isShellScript);
    yield* runExternalLinter({
      tool: 'shellcheck',
      args: ['--severity=warning'],
      files,
      installHint: 'brew install shellcheck, or apt-get install shellcheck',
    });
  })
);
