#!/usr/bin/env bun

import { Effect } from 'effect';

import { runTeeStderr } from '../lib/command';
import { CheckFailed, CommandFailed } from '../lib/errors';
import { runScript } from '../lib/run-script';

const CLIPPY = [
  'cargo',
  'clippy',
  '--workspace',
  '--locked',
  '--all-targets',
  '--',
  '-D',
  'warnings',
];

runScript(
  Effect.gen(function* () {
    const result = yield* runTeeStderr(CLIPPY, { env: { CARGO_TERM_COLOR: 'never' } });
    if (result.exitCode !== 0) {
      return yield* new CommandFailed({
        message: `cargo clippy exited with code ${result.exitCode}`,
        command: CLIPPY.join(' '),
        exitCode: result.exitCode,
      });
    }
    const cargoWarnings = result.stderr.split('\n').filter((line) => line.startsWith('warning:'));
    if (cargoWarnings.length > 0) {
      return yield* new CheckFailed({
        message:
          '\nClippy passed, but cargo itself warned (an unused Cargo.toml key, say), which -D warnings does not reach.',
      });
    }
  })
);
