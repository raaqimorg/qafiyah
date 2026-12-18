#!/usr/bin/env bun

import { Console, Effect, Schema } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';

import { output, run } from '../lib/command';
import { CheckFailed, UsageError } from '../lib/errors';
import { decodeJson } from '../lib/json';
import { runScript } from '../lib/run-script';

const PLACEHOLDER = 'build-check-not-a-real-secret';

const env = {
  POSTGRES_PASSWORD: process.env['POSTGRES_PASSWORD'] ?? PLACEHOLDER,
  PG_API_PASSWORD: process.env['PG_API_PASSWORD'] ?? PLACEHOLDER,
  PG_MONITOR_PASSWORD: process.env['PG_MONITOR_PASSWORD'] ?? PLACEHOLDER,
  GRAFANA_ADMIN_PASSWORD: process.env['GRAFANA_ADMIN_PASSWORD'] ?? PLACEHOLDER,
};

const ComposeConfig = Schema.Struct({
  services: Schema.Record(
    Schema.String,
    Schema.Struct({ build: Schema.optionalKey(Schema.Unknown) })
  ),
});

const buildableServices = Effect.gen(function* () {
  const json = yield* output(['./scripts/dev/compose.sh', 'config', '--format', 'json'], { env });
  const config = yield* decodeJson(ComposeConfig, json);
  const services = Object.entries(config.services)
    .filter(([, service]) => service.build !== undefined && service.build !== null)
    .map(([name]) => name)
    .toSorted();
  if (services.length === 0) {
    return yield* new CheckFailed({ message: 'compose reports no service with a build section' });
  }
  return services;
});

const buildImages = Command.make(
  'build-images',
  {
    list: Flag.Boolean('list').pipe(
      Flag.withDescription('Print the buildable services as JSON and build nothing'),
      Flag.withDefault(false)
    ),
    requested: Argument.String('service').pipe(
      Argument.withDescription('Services to build (default: every buildable service)'),
      Argument.variadic()
    ),
  },
  Effect.fn(function* ({ list, requested }) {
    const services = yield* buildableServices;
    if (list) return yield* Console.log(JSON.stringify(services));
    const unknown = requested.filter((name) => !services.includes(name));
    if (unknown.length > 0) {
      return yield* new UsageError({
        message: `compose reports no buildable service named ${unknown.join(', ')}. It has: ${services.join(', ')}.`,
      });
    }
    const targets = requested.length > 0 ? requested : services;
    for (const service of targets) {
      yield* Console.log(`\n── building ${service} ──`);
      yield* run(['./scripts/dev/compose.sh', 'build', service], { env }).pipe(
        Effect.tapError(() => Console.error(`\nThe ${service} image does not build.`))
      );
    }
    yield* Console.log(
      targets.length === services.length
        ? `\nEvery deployable image builds: ${targets.join(', ')}.`
        : `\nBuilds: ${targets.join(', ')}.`
    );
  })
);

runScript(Command.run(buildImages, { version: '1' }));
