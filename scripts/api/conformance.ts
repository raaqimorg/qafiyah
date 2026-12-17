#!/usr/bin/env bun

import { Config, Effect, Option } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';

import { API_KEY_HEADER, API_V1_PREFIX, DEV_API_PORT, PRODUCTION_API_URL } from '@qafiyah/config';

import { run } from '../lib/command';
import { UsageError } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

const SCHEMATHESIS_IMAGE = 'schemathesis/schemathesis:4.29.1';

const CHECKS = [
  'not_a_server_error',
  'status_code_conformance',
  'content_type_conformance',
  'response_headers_conformance',
  'response_schema_conformance',
  'positive_data_acceptance',
];

const FUZZ_SEED = '407';

const apiKey = Config.option(Config.String('SMOKE_API_KEY')).pipe(
  Config.flatMap((key) =>
    Option.isSome(key) ? Config.succeed(key) : Config.option(Config.String('STATIC_API_KEY_FULL'))
  )
);

const conformance = Command.make(
  'conformance',
  {
    target: Argument.Literals('target', ['dev', 'prod']).pipe(
      Argument.withDescription('The API to test'),
      Argument.withDefault('dev')
    ),
    fuzz: Flag.Boolean('fuzz').pipe(
      Flag.withDescription('Fuzz the dev API instead of sending the documented examples'),
      Flag.withDefault(false)
    ),
    seed: Flag.String('seed').pipe(
      Flag.withDescription('The fuzzing seed'),
      Flag.withDefault(FUZZ_SEED)
    ),
    maxExamples: Flag.Int('max-examples').pipe(
      Flag.withDescription('The most examples to generate for each operation'),
      Flag.optional
    ),
  },
  Effect.fn(function* ({ target, fuzz, seed, maxExamples }) {
    if (fuzz && target === 'prod') {
      return yield* new UsageError({ message: 'api:fuzz runs only against the dev stack' });
    }
    const config = fuzz ? 'schemathesis-fuzz.toml' : 'schemathesis.toml';
    const phases = fuzz
      ? [
          '--phases',
          'examples,coverage,fuzzing',
          '--mode',
          'all',
          '--checks',
          'all',
          '--seed',
          seed,
          ...Option.match(maxExamples, {
            onNone: () => [],
            onSome: (count) => ['--max-examples', String(count)],
          }),
        ]
      : ['--phases', 'examples', '--checks', CHECKS.join(',')];
    const base =
      target === 'prod'
        ? `${PRODUCTION_API_URL}${API_V1_PREFIX}`
        : `http://host.docker.internal:${DEV_API_PORT}${API_V1_PREFIX}`;
    const key = yield* apiKey;
    yield* run([
      'docker',
      'run',
      '--rm',
      '--add-host=host.docker.internal:host-gateway',
      '--volume',
      `${ROOT}/apps/api/generated/openapi/openapi.json:/spec/openapi.json:ro`,
      '--volume',
      `${ROOT}/scripts/api/${config}:/spec/schemathesis.toml:ro`,
      SCHEMATHESIS_IMAGE,
      '--config-file',
      '/spec/schemathesis.toml',
      'run',
      '/spec/openapi.json',
      '--url',
      base,
      ...phases,
      ...Option.match(key, {
        onNone: () => [],
        onSome: (value) => ['--header', `${API_KEY_HEADER}: ${value}`],
      }),
    ]);
  })
);

runScript(Command.run(conformance, { version: '1' }));
