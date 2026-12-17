#!/usr/bin/env bun

import { homedir } from 'node:os';
import { join } from 'node:path';

import { Console, Effect, FileSystem } from 'effect';
import { Argument, Command } from 'effect/cli';

import { capture, which } from '../lib/command';
import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { SECRETS_ENVIRONMENTS, type SecretsEnvironment } from './schema';
import { checkDecryptedValues, checkEncryptedNames } from './validate';

const AGE_KEY_PATHS = [
  join(homedir(), '.config/sops/age/keys.txt'),
  join(homedir(), 'Library/Application Support/sops/age/keys.txt'),
];

const hasAgeKey = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  if ((process.env['SOPS_AGE_KEY'] ?? '') !== '') return true;
  const keyFile = process.env['SOPS_AGE_KEY_FILE'];
  if (keyFile !== undefined && keyFile !== '') return yield* fs.exists(keyFile);
  const found = yield* Effect.filter(AGE_KEY_PATHS, (path) => fs.exists(path));
  return found.length > 0;
});

const decryptProblems = Effect.fn('decryptProblems')(function* (
  env: SecretsEnvironment,
  path: string
) {
  if ((yield* which('sops'))._tag === 'None') {
    return ['sops is not installed (brew install sops), values were not checked'];
  }
  const result = yield* capture([
    'sops',
    'decrypt',
    '--input-type',
    'dotenv',
    '--output-type',
    'dotenv',
    path,
  ]);
  if (result.exitCode !== 0) {
    return [`sops could not decrypt ${path}: ${result.stderr.trim()}`];
  }
  return checkDecryptedValues(env, result.stdout);
});

const checkEnvironment = Effect.fn('checkEnvironment')(function* (
  env: SecretsEnvironment,
  canDecrypt: boolean
) {
  const fs = yield* FileSystem.FileSystem;
  const path = join(ROOT, `secrets/${env}.enc.env`);
  if (!(yield* fs.exists(path))) return [];
  const names = checkEncryptedNames(env, yield* fs.readFileString(path));
  if (names.length > 0 || !canDecrypt) return names;
  return yield* decryptProblems(env, path);
});

const check = Command.make(
  'secrets-check',
  {
    environments: Argument.Literals('environment', SECRETS_ENVIRONMENTS).pipe(
      Argument.withDescription('The environments to check (default: all)'),
      Argument.variadic()
    ),
  },
  Effect.fn(function* ({ environments }) {
    const selected = environments.length > 0 ? environments : SECRETS_ENVIRONMENTS;
    const canDecrypt = yield* hasAgeKey;
    const reports = yield* Effect.forEach(selected, (env) =>
      checkEnvironment(env, canDecrypt).pipe(
        Effect.map((problems) =>
          problems.length === 0
            ? []
            : [`secrets/${env}.enc.env:`, ...problems.map((problem) => `  ✗ ${problem}`)]
        )
      )
    );
    const lines = reports.flat();
    if (lines.length > 0) return yield* new CheckFailed({ message: lines.join('\n') });
    yield* Console.log(`secrets match the schema: ${selected.join(', ')}.`);
  })
);

runScript(Command.run(check, { version: '1' }));
