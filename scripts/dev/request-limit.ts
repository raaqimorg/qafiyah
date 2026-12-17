#!/usr/bin/env bun

import { Clock, Config, Console, Duration, Effect, Option } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';
import { HttpClient, type HttpClientError, HttpClientRequest } from 'effect/http';

import {
  API_KEY_HEADER,
  API_V1_PREFIX,
  DEV_API_PORT,
  DEV_GATEWAY_PORT,
  PRODUCTION_API_URL,
} from '@qafiyah/config';

import { CheckFailed } from '../lib/errors';
import { runScript } from '../lib/run-script';

const DEFAULT_REQUEST_COUNT = 10;
const DRAIN_MAX_REQUESTS = 10_000;
const DRAIN_INTERVAL_MS = 120;
const DRAIN_RETRIES = 3;
const PER_SECOND_RETRY_SECONDS = 5;
const GATEWAY_PROBE_TIMEOUT_MS = 1000;
const PROBE_PATH = `${API_V1_PREFIX}/meters`;

const LIMIT_HEADER = 'x-ratelimit-limit';
const REMAINING_HEADER = 'x-ratelimit-remaining';
const RESET_HEADER = 'x-ratelimit-reset';

const API_HOST = new URL(PRODUCTION_API_URL).host;

type Args = {
  readonly key: string | undefined;
  readonly count: number;
};

type Probe = {
  readonly status: number;
  readonly limit: number | undefined;
  readonly remaining: number | undefined;
  readonly reset: number | undefined;
  readonly retryAfter: number | undefined;
};

const dim = (s: string) => `\u001B[2m${s}\u001B[0m`;
const bold = (s: string) => `\u001B[1m${s}\u001B[0m`;
const red = (s: string) => `\u001B[31m${s}\u001B[0m`;
const green = (s: string) => `\u001B[32m${s}\u001B[0m`;
const yellow = (s: string) => `\u001B[33m${s}\u001B[0m`;

const GATEWAY_URL = `http://localhost:${DEV_GATEWAY_PORT}`;
const DIRECT_API_URL = `http://localhost:${DEV_API_PORT}`;

const isReachable = (url: string) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    yield* client.get(url);
    return true;
  }).pipe(
    Effect.timeoutOrElse({
      duration: Duration.millis(GATEWAY_PROBE_TIMEOUT_MS),
      orElse: () => Effect.succeed(false),
    }),
    Effect.orElseSucceed(() => false)
  );

const resolveBaseUrl = Effect.gen(function* () {
  const configured = yield* Config.option(Config.String('REQUEST_LIMIT_API_URL'));
  if (Option.isSome(configured)) return configured.value;
  return (yield* isReachable(GATEWAY_URL)) ? GATEWAY_URL : DIRECT_API_URL;
});

const targetsLoopback = (baseUrl: string): boolean => {
  const { hostname } = new URL(baseUrl);
  return hostname === 'localhost' || hostname === '127.0.0.1';
};

const isCount = (value: string) => /^\d+$/u.test(value);

const parseArgs = (values: readonly string[]): Args => {
  const key = values.find((value) => value.startsWith('qaf_') || !isCount(value));
  const countArg = values.find((value) => isCount(value));
  return { key, count: countArg === undefined ? DEFAULT_REQUEST_COUNT : Number(countArg) };
};

const numberHeader = (headers: Readonly<Record<string, string | undefined>>, name: string) => {
  const raw = headers[name];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
};

const hit = (baseUrl: string, key: string | undefined) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const headers: Record<string, string> = {};
    if (key !== undefined) headers[API_KEY_HEADER] = key;
    if (targetsLoopback(baseUrl)) headers['host'] = API_HOST;
    const response = yield* client.execute(
      HttpClientRequest.get(`${baseUrl}${PROBE_PATH}`, { headers })
    );
    yield* response.arrayBuffer;
    const probe: Probe = {
      status: response.status,
      limit: numberHeader(response.headers, LIMIT_HEADER),
      remaining: numberHeader(response.headers, REMAINING_HEADER),
      reset: numberHeader(response.headers, RESET_HEADER),
      retryAfter: numberHeader(response.headers, 'retry-after'),
    };
    return probe;
  });

const isPerSecondLimit = (probe: Probe): boolean =>
  probe.retryAfter !== undefined && probe.retryAfter <= PER_SECOND_RETRY_SECONDS;

function line(index: number, total: number, probe: Probe): string {
  const n = dim(`${String(index).padStart(String(total).length)}/${total}`);
  const status = probe.status === 429 ? red('429') : green(String(probe.status));
  const remaining = probe.remaining === undefined ? dim('n/a') : String(probe.remaining);
  const which = probe.status === 429 ? ` ${isPerSecondLimit(probe) ? 'per second' : 'hourly'}` : '';
  const retry =
    probe.retryAfter === undefined ? '' : yellow(`  retry-after ${probe.retryAfter}s${which}`);
  return `  ${n}  ${status}  remaining ${remaining}${retry}`;
}

const drainHit = (baseUrl: string, key: string | undefined) => {
  const attempt = (
    probe: Probe,
    count: number
  ): Effect.Effect<Probe, HttpClientError.HttpClientError, HttpClient.HttpClient> =>
    count < DRAIN_RETRIES && probe.status === 429 && isPerSecondLimit(probe)
      ? Effect.sleep(Duration.seconds(probe.retryAfter ?? 1)).pipe(
          Effect.andThen(hit(baseUrl, key)),
          Effect.flatMap((next) => attempt(next, count + 1))
        )
      : Effect.succeed(probe);
  return hit(baseUrl, key).pipe(Effect.flatMap((first) => attempt(first, 0)));
};

const requestLimit = Command.make(
  'request-limit',
  {
    values: Argument.String('key-or-count').pipe(
      Argument.withDescription(
        `An API key (default: anonymous) and a request count (default: ${DEFAULT_REQUEST_COUNT}), in any order`
      ),
      Argument.variadic()
    ),
    drain: Flag.Boolean('drain').pipe(
      Flag.withDescription('Spend the whole hourly allowance, then send one more'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* ({ values, drain }) {
    const { key, count } = parseArgs(values);
    const baseUrl = yield* resolveBaseUrl;

    yield* Console.log(bold('\nrequest limit probe'));
    yield* Console.log(`  target   ${baseUrl}${PROBE_PATH}`);
    if (baseUrl === DIRECT_API_URL) {
      yield* Console.log(dim(`           gateway not running, probing the api directly`));
    }
    if (targetsLoopback(baseUrl)) yield* Console.log(`  host     ${API_HOST}`);
    yield* Console.log(
      `  caller   ${key === undefined ? 'anonymous (per-IP bucket)' : `${key.slice(0, 12)}…`}\n`
    );

    const first = yield* hit(baseUrl, key);
    if (first.limit === undefined) {
      return yield* new CheckFailed({
        message:
          red('  no x-ratelimit headers came back.\n') +
          dim(
            '  Is the stack up (bun run dev), and does REQUEST_LIMIT_API_URL point at the gateway or the api?\n' +
              '  A response from the website rather than the api means the Host header was dropped.\n'
          ),
      });
    }

    yield* Console.log(`  limit    ${first.limit} per window`);
    if (first.reset !== undefined) {
      const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
      const seconds = Math.max(0, first.reset - now);
      yield* Console.log(`  resets   in ${Math.floor(seconds / 60)}m ${seconds % 60}s\n`);
    }

    let planned = count;
    if (drain) {
      const remaining = first.remaining ?? 0;
      if (remaining > DRAIN_MAX_REQUESTS) {
        return yield* new CheckFailed({
          message:
            red(`  refusing to drain ${remaining} requests.\n`) +
            dim(
              '  Outside production the anonymous limit is effectively unlimited.\n' +
                '  Pass a key, or restart the API with ANONYMOUS_HOURLY_REQUEST_LIMIT=20.\n'
            ),
        });
      }
      planned = remaining + 1;
      yield* Console.log(
        dim(`  draining ${remaining} remaining, pacing under the per second limit, then one more\n`)
      );
    }

    yield* Console.log(line(1, planned + 1, first));
    let sawHourly = first.status === 429 && !isPerSecondLimit(first);
    let sawPerSecondLimit = first.status === 429 && isPerSecondLimit(first);

    for (let i = 0; i < planned; i += 1) {
      if (drain) yield* Effect.sleep(Duration.millis(DRAIN_INTERVAL_MS));
      const probe = drain ? yield* drainHit(baseUrl, key) : yield* hit(baseUrl, key);
      yield* Console.log(line(i + 2, planned + 1, probe));
      if (probe.status === 429) {
        if (isPerSecondLimit(probe)) sawPerSecondLimit = true;
        else sawHourly = true;
      }
    }

    yield* Console.log('');
    if (sawHourly) {
      return yield* Console.log(
        green('  the hourly request limit is enforced: a 429 was returned.\n')
      );
    }
    if (sawPerSecondLimit) {
      return yield* Console.log(
        green(
          '  the per second request limit is enforced: a 429 was returned within the second.\n'
        ) + dim('  Pass --drain to spend the hourly allowance instead.\n')
      );
    }
    const last = yield* hit(baseUrl, key);
    yield* Console.log(
      dim(`  no 429 yet. ${last.remaining ?? '?'} of ${last.limit} left this window.\n`)
    );
  })
);

runScript(Command.run(requestLimit, { version: '1' }));
