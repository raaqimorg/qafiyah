#!/usr/bin/env bun

import { Effect, Schema } from 'effect';
import { Command } from 'effect/cli';

import { runCargoBin } from '../lib/cargo';
import { checkFlag } from '../lib/cli';
import { writeOrCheckGeneratedFile } from '../lib/generated-file';
import { decodeJson } from '../lib/json';
import { runScript } from '../lib/run-script';

const OUT = 'apps/api/generated/openapi/openapi.json';

const OpenApiPaths = Schema.Struct({
  paths: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
});

const generate = Command.make(
  'openapi-generate',
  { check: checkFlag },
  Effect.fn(function* ({ check }) {
    const rendered = yield* runCargoBin('openapi-dump');
    const document = yield* decodeJson(OpenApiPaths, rendered);
    yield* writeOrCheckGeneratedFile({
      out: OUT,
      rendered,
      summary: `${Object.keys(document.paths ?? {}).length} paths`,
      remedy: ['Run: bun run openapi:generate, then review the diff.'],
      check,
    });
  })
);

runScript(Command.run(generate, { version: '1' }));
