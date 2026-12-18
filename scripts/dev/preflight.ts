#!/usr/bin/env bun

import { Console, Duration, Effect, Predicate, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';

import { DEV_API_PORT, DEV_MCP_PORT, DEV_POSTGRES_PORT, DEV_WEB_PORT } from '@qafiyah/config';

import { runScript } from '../lib/run-script';

const HOST = '127.0.0.1';
const POSTGRES_CONNECT_MS = 1000;

const PORTS = { api: DEV_API_PORT, web: DEV_WEB_PORT, mcp: DEV_MCP_PORT } as const;
const PORT_ENV_KEYS = { api: 'PORT', web: 'WEB_PORT', mcp: 'MCP_PORT' } as const;
type PortName = keyof typeof PORTS;

const effectivePort = (name: PortName): number =>
  Number(process.env[PORT_ENV_KEYS[name]] ?? PORTS[name]);

class ListenFailed extends Schema.TaggedError<ListenFailed>()('ListenFailed', {
  message: Schema.String,
  code: Schema.optionalKey(Schema.String),
}) {}

class PortBusy extends Schema.TaggedError<PortBusy>()('PortBusy', {
  message: Schema.String,
}) {}

const errorCode = (cause: unknown): string | undefined => {
  if (!Predicate.hasProperty(cause, 'code')) return undefined;
  return Predicate.isString(cause.code) ? cause.code : undefined;
};

const probePort = (port: number, host: string) =>
  Effect.try({
    try: () => {
      Bun.listen({ hostname: host, port, socket: { data: () => undefined } }).stop(true);
      return 'free' as const;
    },
    catch: (cause) => {
      const code = errorCode(cause);
      return new ListenFailed({
        message: cause instanceof Error ? cause.message : String(cause),
        ...(code === undefined ? {} : { code }),
      });
    },
  }).pipe(
    Effect.catchTag('ListenFailed', (error) =>
      error.code === 'EADDRINUSE' ? Effect.succeed('busy' as const) : Effect.fail(error)
    )
  );

const checkPortFree = (port: number) =>
  Effect.forEach([HOST, '::1'], (host) =>
    probePort(port, host).pipe(
      Effect.catchTag('ListenFailed', (error) =>
        Console.warn(
          `[predev] note: could not probe ${host}:${port}: ${error.message}${error.code === undefined ? '' : ` (${error.code})`}; treating as free`
        ).pipe(Effect.as('free' as const))
      ),
      Effect.flatMap((state) =>
        state === 'busy'
          ? Effect.fail(
              new PortBusy({
                message: [
                  '',
                  `[predev] port ${port} is already in use.`,
                  '[predev] another dev server is probably still running.',
                  '[predev] run `bun run clean` to clear orphans, then try again.',
                  '',
                ].join('\n'),
              })
            )
          : Effect.void
      )
    )
  );

const postgresReachable = (port: number) =>
  Effect.tryPromise(() =>
    Bun.connect({ hostname: HOST, port, socket: { data: () => undefined } })
  ).pipe(
    Effect.map((socket) => {
      socket.end();
      return true;
    }),
    Effect.timeoutOrElse({
      duration: Duration.millis(POSTGRES_CONNECT_MS),
      orElse: () => Effect.succeed(false),
    }),
    Effect.orElseSucceed(() => false)
  );

const preflight = Command.make(
  'preflight',
  {
    target: Argument.Literals('target', ['api', 'web', 'mcp']).pipe(
      Argument.withDescription('The dev server whose port to check'),
      Argument.withDefault('api')
    ),
  },
  Effect.fn(function* ({ target }) {
    yield* checkPortFree(effectivePort(target));
    if (target !== 'api') return;
    const postgresPort = Number(process.env['DEV_POSTGRES_PORT'] ?? DEV_POSTGRES_PORT);
    if (yield* postgresReachable(postgresPort)) return;
    yield* Console.warn(
      [
        '',
        `[predev] warn: Postgres is not reachable on ${HOST}:${postgresPort}.`,
        '[predev] warn: the qafiyah Docker container may not be running.',
        '[predev] warn: run `bun run db:up` to start it.',
        '',
      ].join('\n')
    );
  })
);

runScript(Command.run(preflight, { version: '1' }));
