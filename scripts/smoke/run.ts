#!/usr/bin/env bun

import { Clock, Console, Duration, Effect, FileSystem, Option, Result, Stream } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import { match } from 'ts-pattern';

import { API_KEY_HEADER } from '@qafiyah/config';

import { capture, exitCodeOf, run } from '../lib/command';
import { CheckFailed, UsageError } from '../lib/errors';
import { parseJsonObject } from '../lib/json';
import { bold, cyan, dim, green, red, yellow } from '../lib/paint';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

import { expectJsonObject, expectMarkup, expectRateLimited } from './checks';
import { LATENCY_DISABLED, latencyCheck } from './checks/latency';
import {
  fetchWire,
  fetchWireResilient,
  REQUEST_TIMEOUT_MS,
  waitForServer,
  type ServerUnready,
  type WireInit,
} from './http';
import { observabilityChecks } from './observability';
import { conditionals, differentials } from './probes/http-shape';
import {
  limitBursts,
  repeatedSearches,
  caseSplitQueryPages,
  strayQueryPages,
  strayQueryRedirects,
} from './probes/page-cache';
import { anonymousBursts } from './probes/rate-limit';
import { SUITES } from './suites';
import { latencyTargets } from './suites/latency';
import { ALL_SURFACES } from './surfaces';
import {
  API,
  API_KEY,
  authHeaders,
  CONCURRENCY,
  hostHeader,
  MCP,
  SEARCH,
  STACK_STATIC_API_KEY_FULL,
  STACK_STATIC_API_KEY_INTERNAL,
  STACK_STATIC_API_KEY_MCP,
  STACK_GRAFANA_PASSWORD,
  STACK_OAUTH_STATE_SECRET,
  STACK_CURSOR_SECRET,
  SURFACE,
  SURFACE_SELECTION,
  VERIFIED_BOT_HEADER,
  WEB,
} from './target';
import { tripChecks } from './trips';

import type { CachedPageProbe } from './probes/page-cache';
import type { Host, SurfaceName } from './surfaces';
import type { Check, Expectation, LimitBurst, Probe, RequestBurst, WireHead } from './types';

const DEV_SERVER_LOG = '/tmp/dev-server.log';
const SHUTDOWN_GRACE_MS = 5000;

function probeSurfaces(probe: Probe): readonly SurfaceName[] {
  if (probe.surfaces) return probe.surfaces;
  if (probe.devOnly) return ['dev'];
  if (probe.prodOnly) return ['prod'];
  return ALL_SURFACES;
}

function probeHost(probe: Probe): Host {
  if (probe.host) return probe.host;
  if (probe.url.startsWith(`${API}/v1`) || probe.url.startsWith(`${API}/healthz`)) return 'api';
  return 'web';
}

function probeKeyHeaders(probe: Probe): Readonly<Record<string, string>> {
  if (probe.anonymousClient) return {};
  if (probe.apiKey !== undefined) return { [API_KEY_HEADER]: probe.apiKey };
  if (SURFACE.name === 'stack') {
    if (probeHost(probe) === 'api' && API_KEY) return { [API_KEY_HEADER]: API_KEY };
    return {};
  }
  return authHeaders(probe.url) ?? {};
}

const withDefaultCheck = (probes: readonly Probe[]): readonly Probe[] =>
  probes.map((probe) => {
    if (probe.check || probe.checks || probe.expect !== 'ok') return probe;
    if (probe.url.startsWith(SEARCH)) return { ...probe, check: expectJsonObject };
    if (probe.url.startsWith(WEB)) return { ...probe, check: expectMarkup };
    return probe;
  });

function statusMatches(expect: Expectation, status: number): boolean {
  if (typeof expect === 'number') return status === expect;
  if (Array.isArray(expect)) return expect.includes(status);
  return expect === 'ok' ? status === 200 : status === 404;
}

function describeExpectation(expect: Expectation): string {
  if (typeof expect === 'number') return String(expect);
  if (Array.isArray(expect)) return expect.join(' or ');
  return expect === 'ok' ? '200' : '404';
}

type Verdict = 'pass' | 'fail' | 'skip';
type Outcome = {
  readonly note: string;
  readonly url: string;
  readonly ms: number;
  readonly verdict: Verdict;
  readonly detail?: string;
};

const pass = (note: string, url: string, ms: number): Outcome => ({
  note,
  url,
  ms,
  verdict: 'pass',
});
const fail = (note: string, url: string, ms: number, detail: string): Outcome => ({
  note,
  url,
  ms,
  verdict: 'fail',
  detail,
});
const skip = (note: string, url: string, detail: string): Outcome => ({
  note,
  url,
  ms: 0,
  verdict: 'skip',
  detail,
});

const skipReason = (probe: Probe, published: ReadonlySet<string>): string | null => {
  if (!probeSurfaces(probe).includes(SURFACE.name)) return `not on the ${SURFACE.name} surface`;
  if (probe.locale !== undefined && !published.has(probe.locale))
    return `the ${probe.locale} locale is not published here`;
  return null;
};

const outcomeLine = (o: Outcome) => {
  const ms = dim(`${o.ms.toFixed(0)}ms`);
  return match(o.verdict)
    .with('skip', () => Console.log(`${yellow('SKIP')}  ${o.note}  ${dim(`(${o.detail})`)}`))
    .with('pass', () => Console.log(`${green('OK')}    ${o.note}  ${ms}`))
    .with('fail', () =>
      Console.error(`${red('FAIL')}  ${o.note}  ${ms}  →  ${o.detail}\n      ${dim(o.url)}`)
    )
    .exhaustive();
};

const heading = (text: string) => Console.log(`\n${cyan('[')} ${bold(text)} ${cyan(']')}`);

const elapsedSince = (started: number) =>
  Clock.currentTimeMillis.pipe(Effect.map((now) => now - started));

function runChecks(body: string, res: WireHead, checks: readonly Check[]): string | null {
  for (const check of checks) {
    const result = check.run(body, res);
    if (Result.isFailure(result)) return `${check.name}: ${result.failure}`;
  }
  return null;
}

const runPathAsIs = (probe: Probe, headers: Readonly<Record<string, string>>, started: number) =>
  Effect.gen(function* () {
    const sent = yield* Effect.result(
      capture([
        'curl',
        '--silent',
        '--path-as-is',
        '--max-time',
        String(REQUEST_TIMEOUT_MS / 1000),
        '--output',
        '/dev/null',
        '--write-out',
        '%{http_code}',
        ...Object.entries(headers).flatMap(([name, value]) => ['--header', `${name}: ${value}`]),
        probe.url,
      ])
    );
    const ms = yield* elapsedSince(started);
    if (Result.isFailure(sent)) return fail(probe.note, probe.url, ms, sent.failure.message);
    const status = Number(sent.success.stdout.trim());
    const expected = probe.expectOn?.[SURFACE.name] ?? probe.expect;
    if (expected === undefined)
      return fail(probe.note, probe.url, ms, 'a raw path probe needs an expect');
    return statusMatches(expected, status)
      ? pass(probe.note, probe.url, ms)
      : fail(probe.note, probe.url, ms, `HTTP ${status}, wanted ${describeExpectation(expected)}`);
  });

const runProbe = (probe: Probe) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const headers: Record<string, string> = { ...probeKeyHeaders(probe), ...probe.headers };
    if (SURFACE.name === 'stack') Object.assign(headers, stackHeaders(probeHost(probe), true));
    const init: WireInit = {
      ...(probe.method === undefined ? {} : { method: probe.method }),
      ...(probe.body === undefined ? {} : { body: probe.body }),
      ...(probe.redirect === undefined ? {} : { redirect: probe.redirect }),
      headers,
    };
    if (probe.pathAsIs === true) return yield* runPathAsIs(probe, headers, started);
    const result = yield* Effect.result(fetchWireResilient(probe.url, REQUEST_TIMEOUT_MS, init));
    const ms = yield* elapsedSince(started);
    if (Result.isFailure(result)) {
      return fail(probe.note, probe.url, ms, `${result.failure.kind}: ${result.failure.message}`);
    }
    const { status, body, res } = result.success;
    const override = probe.expectOn?.[SURFACE.name];
    const expected = override ?? probe.expect;
    if (expected !== undefined && !statusMatches(expected, status)) {
      return fail(
        probe.note,
        probe.url,
        ms,
        `HTTP ${status}, wanted ${describeExpectation(expected)}`
      );
    }
    if (override !== undefined) return pass(probe.note, probe.url, ms);
    if (probe.check !== undefined) {
      const checked = probe.check(body, res);
      if (Result.isFailure(checked))
        return fail(probe.note, probe.url, ms, `body check: ${checked.failure}`);
    }
    if (probe.checks !== undefined) {
      const checked = runChecks(body, res, probe.checks);
      if (checked !== null) return fail(probe.note, probe.url, ms, checked);
    }
    return pass(probe.note, probe.url, ms);
  });

function hostForUrl(url: string): 'web' | 'api' {
  if (url.startsWith(`${API}/v1`) || url.startsWith(`${API}/healthz`)) return 'api';
  return 'web';
}

function stackHeaders(host: Host, verifiedBot: boolean): Record<string, string> {
  return {
    Host: hostHeader(host),
    ...(verifiedBot ? { [VERIFIED_BOT_HEADER]: 'true' } : {}),
  };
}

function smokeHeaders(url: string): Readonly<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (API_KEY !== undefined && API_KEY !== '' && hostForUrl(url) === 'api')
    headers[API_KEY_HEADER] = API_KEY;
  if (SURFACE.name === 'stack') Object.assign(headers, stackHeaders(hostForUrl(url), true));
  return headers;
}

const smokeInit = (url: string): WireInit => ({ headers: smokeHeaders(url) });

const WARM_SEARCHES = [
  'query=سلام&sections=poems',
  'query=المتنبي&sections=poets',
  'query=بحر&sections=poems&exact=true',
];

const warmSearch = Effect.forEach(
  WARM_SEARCHES,
  (query) => {
    const url = `${SEARCH}?${encodeURI(query)}`;
    return Effect.ignore(fetchWire(url, REQUEST_TIMEOUT_MS, smokeInit(url)));
  },
  { discard: true }
);

const runDifferential = (diff: (typeof differentials)[number]) =>
  Effect.gen(function* () {
    const url = `${diff.a}  ⟂  ${diff.b}`;
    const started = yield* Clock.currentTimeMillis;
    const [ra, rb] = yield* Effect.all(
      [
        Effect.result(fetchWireResilient(diff.a, REQUEST_TIMEOUT_MS, smokeInit(diff.a))),
        Effect.result(fetchWireResilient(diff.b, REQUEST_TIMEOUT_MS, smokeInit(diff.b))),
      ],
      { concurrency: 2 }
    );
    const ms = yield* elapsedSince(started);
    if (Result.isFailure(ra))
      return fail(diff.note, url, ms, `A ${ra.failure.kind}: ${ra.failure.message}`);
    if (Result.isFailure(rb))
      return fail(diff.note, url, ms, `B ${rb.failure.kind}: ${rb.failure.message}`);
    if (ra.success.status !== 200)
      return fail(diff.note, url, ms, `A returned HTTP ${ra.success.status}`);
    if (rb.success.status !== 200)
      return fail(diff.note, url, ms, `B returned HTTP ${rb.success.status}`);
    if (ra.success.body === rb.success.body) {
      return fail(diff.note, url, ms, `A and B are byte-identical: ${diff.because}`);
    }
    return pass(diff.note, url, ms);
  });

const runConditional = (c: (typeof conditionals)[number]) =>
  Effect.gen(function* () {
    if (!c.surfaces.includes(SURFACE.name))
      return skip(c.note, c.url, `not on the ${SURFACE.name} surface`);
    const started = yield* Clock.currentTimeMillis;
    const first = yield* Effect.result(
      fetchWireResilient(c.url, REQUEST_TIMEOUT_MS, smokeInit(c.url))
    );
    if (Result.isFailure(first)) {
      return fail(
        c.note,
        c.url,
        yield* elapsedSince(started),
        `${first.failure.kind}: ${first.failure.message}`
      );
    }
    const etag = first.success.res.headers.get('etag');
    if (etag === null || etag === '') {
      return fail(c.note, c.url, yield* elapsedSince(started), 'no ETag emitted');
    }
    const headers = { ...smokeHeaders(c.url), 'If-None-Match': etag };
    const second = yield* Effect.result(fetchWireResilient(c.url, REQUEST_TIMEOUT_MS, { headers }));
    const ms = yield* elapsedSince(started);
    if (Result.isFailure(second)) {
      return fail(
        c.note,
        c.url,
        ms,
        `revalidate ${second.failure.kind}: ${second.failure.message}`
      );
    }
    if (second.success.status !== 304)
      return fail(c.note, c.url, ms, `expected 304, got ${second.success.status}`);
    return pass(c.note, c.url, ms);
  });

const SERVED_FROM_CACHE = new Set(['HIT', 'STALE', 'UPDATING', 'REVALIDATED']);
const NGINX_CACHE_MIN_USES = 2;

const runServedFromCache = (note: string, url: string, then: string) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    for (let use = 0; use < NGINX_CACHE_MIN_USES; use += 1) {
      const warm = yield* Effect.result(
        fetchWireResilient(url, REQUEST_TIMEOUT_MS, smokeInit(url))
      );
      if (Result.isFailure(warm))
        return fail(note, url, yield* elapsedSince(started), `warm-up ${warm.failure.message}`);
      if (warm.success.status !== 200) {
        return fail(
          note,
          url,
          yield* elapsedSince(started),
          `warm-up returned ${warm.success.status}`
        );
      }
    }
    const second = yield* Effect.result(
      fetchWireResilient(then, REQUEST_TIMEOUT_MS, smokeInit(then))
    );
    const ms = yield* elapsedSince(started);
    if (Result.isFailure(second))
      return fail(note, then, ms, `${second.failure.kind}: ${second.failure.message}`);
    if (second.success.status !== 200)
      return fail(note, then, ms, `returned ${second.success.status}`);
    const cache = second.success.res.headers.get('x-cache-status');
    if (cache === null || !SERVED_FROM_CACHE.has(cache)) {
      return fail(
        note,
        then,
        ms,
        `x-cache-status ${cache ?? 'missing'}, expected the cached entry`
      );
    }
    return pass(note, then, ms);
  });

const runStrayQueryPage = (page: CachedPageProbe) =>
  runServedFromCache(page.note, page.url, `${page.url}?smoke=${crypto.randomUUID()}`);

const manual = (url: string): WireInit => ({ ...smokeInit(url), redirect: 'manual' });

const runCaseSplitQuery = (page: CachedPageProbe) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const marker = crypto.randomUUID();
    const mixed = `${page.url}?Q=${marker}-a&q=${marker}-b`;
    for (let use = 0; use < NGINX_CACHE_MIN_USES; use += 1) {
      const warm = yield* Effect.result(
        fetchWireResilient(mixed, REQUEST_TIMEOUT_MS, smokeInit(mixed))
      );
      if (Result.isFailure(warm))
        return fail(page.note, mixed, yield* elapsedSince(started), warm.failure.message);
    }
    const plain = `${page.url}?q=${marker}-a`;
    const read = yield* Effect.result(
      fetchWireResilient(plain, REQUEST_TIMEOUT_MS, smokeInit(plain))
    );
    const ms = yield* elapsedSince(started);
    if (Result.isFailure(read)) return fail(page.note, plain, ms, read.failure.message);
    const cache = read.success.res.headers.get('x-cache-status');
    if (cache !== null && SERVED_FROM_CACHE.has(cache))
      return fail(page.note, plain, ms, `x-cache-status ${cache}: it got the page stored for Q`);
    if (read.success.body.includes(`${marker}-b`))
      return fail(page.note, plain, ms, 'the page holds the other search');
    return pass(page.note, plain, ms);
  });

const runStrayQueryRedirect = (page: CachedPageProbe) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const stray = `${page.url}?smoke=${crypto.randomUUID()}`;
    for (let use = 0; use < NGINX_CACHE_MIN_USES; use += 1) {
      const warm = yield* Effect.result(
        fetchWireResilient(stray, REQUEST_TIMEOUT_MS, manual(stray))
      );
      if (Result.isFailure(warm))
        return fail(page.note, stray, yield* elapsedSince(started), warm.failure.message);
      if (warm.success.status !== 301) {
        return fail(
          page.note,
          stray,
          yield* elapsedSince(started),
          `expected 301, got ${warm.success.status}`
        );
      }
    }
    const bare = yield* Effect.result(
      fetchWireResilient(page.url, REQUEST_TIMEOUT_MS, manual(page.url))
    );
    const ms = yield* elapsedSince(started);
    if (Result.isFailure(bare)) return fail(page.note, page.url, ms, bare.failure.message);
    return bare.success.status === 200
      ? pass(page.note, page.url, ms)
      : fail(page.note, page.url, ms, `the bare page answered ${bare.success.status}`);
  });

const runRepeatedSearch = (search: CachedPageProbe) =>
  runServedFromCache(search.note, search.url, search.url);

const fireBurst = (
  burstSpec: RequestBurst,
  init: WireInit,
  concurrency: 'unbounded' | 1 = 'unbounded'
) =>
  Effect.forEach(
    Array.from({ length: burstSpec.count }),
    () => Effect.result(fetchWire(burstSpec.url, REQUEST_TIMEOUT_MS, init)),
    { concurrency }
  );

const runLimitBurst = (spec: LimitBurst) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const results = yield* fireBurst(spec, {
      ...(spec.method === undefined ? {} : { method: spec.method }),
      ...(spec.body === undefined ? {} : { body: spec.body }),
      headers: {
        ...spec.headers,
        ...stackHeaders(spec.host ?? hostForUrl(spec.url), spec.verifiedBot),
      },
    });
    const ms = yield* elapsedSince(started);
    let limited = 0;
    for (const [index, result] of results.entries()) {
      const label = `request ${index + 1}/${spec.count}`;
      if (Result.isFailure(result)) {
        return fail(
          spec.note,
          spec.url,
          ms,
          `${label} ${result.failure.kind}: ${result.failure.message}`
        );
      }
      const { status, res } = result.success;
      if (status !== 200 && status !== 429)
        return fail(spec.note, spec.url, ms, `${label} returned ${status}`);
      if (status === 429) {
        if (res.headers.get('retry-after') === null) {
          return fail(spec.note, spec.url, ms, `${label} is a 429 without Retry-After`);
        }
        const host = spec.host ?? hostForUrl(spec.url);
        if (host === 'api' && res.headers.get('access-control-allow-origin') === null) {
          return fail(spec.note, spec.url, ms, `${label} is a 429 a browser cannot read (no CORS)`);
        }
        limited += 1;
      }
    }
    if (spec.expect === 'limited' && limited === 0)
      return fail(spec.note, spec.url, ms, `none of ${spec.count} was limited`);
    if (spec.expect === 'unlimited' && limited > 0)
      return fail(spec.note, spec.url, ms, `${limited} of ${spec.count} were limited`);
    return pass(spec.note, spec.url, ms);
  });

const runAnonymousBurst = (spec: RequestBurst) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const results = yield* fireBurst(spec, {}, 1);
    const ms = yield* elapsedSince(started);
    let lowestRemaining = Number.POSITIVE_INFINITY;
    let limit: number | undefined;
    for (const [index, result] of results.entries()) {
      const label = `request ${index + 1}/${spec.count}`;
      if (Result.isFailure(result)) {
        return fail(
          spec.note,
          spec.url,
          ms,
          `${label} ${result.failure.kind}: ${result.failure.message}`
        );
      }
      const { status, body, res } = result.success;
      if (status >= 500) return fail(spec.note, spec.url, ms, `${label} returned ${status}`);
      const validated = expectRateLimited(body, res);
      if (Result.isFailure(validated))
        return fail(spec.note, spec.url, ms, `${label} ${validated.failure}`);
      const remaining = Number(res.headers.get('X-RateLimit-Remaining'));
      const declared = Number(res.headers.get('X-RateLimit-Limit'));
      if (!Number.isInteger(remaining) || !Number.isInteger(declared)) {
        return fail(spec.note, spec.url, ms, `${label} has no usable X-RateLimit headers`);
      }
      limit = declared;
      lowestRemaining = Math.min(lowestRemaining, remaining);
    }
    if (limit === undefined || lowestRemaining > limit - spec.count) {
      return fail(
        spec.note,
        spec.url,
        ms,
        `the request limit counter did not decrement: lowest remaining ${lowestRemaining} of limit ${String(limit)}`
      );
    }
    return pass(spec.note, spec.url, ms);
  });

const describeUnready = (name: string, error: ServerUnready): string => {
  const hint = SURFACE.manageServer ? ` (see ${DEV_SERVER_LOG})` : '';
  const tail = error.lastError === null ? '' : ` last error: ${error.lastError}.`;
  return `${name} never came up${hint}.${tail}`;
};

const RUNNING_CHECK_MS = 10_000;
const DEV_CONTAINERS = ['db'];

const answers = (url: string) =>
  fetchWire(url, RUNNING_CHECK_MS).pipe(
    Effect.map((wire) => wire.status < 500),
    Effect.orElseSucceed(() => false)
  );

const runningServices = capture([
  './scripts/dev/compose.sh',
  'ps',
  '--status',
  'running',
  '--services',
]).pipe(
  Effect.map((result) => result.stdout.split('\n').filter((line) => line !== '')),
  Effect.orElseSucceed((): readonly string[] => [])
);

const cleanStrays = Effect.ignore(capture(['bun', 'run', 'clean']));

const startDevServer = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const fs = yield* FileSystem.FileSystem;
  yield* Effect.addFinalizer(() => cleanStrays);
  const handle = yield* spawner.spawn(
    ChildProcess.make('bun', ['run', 'dev'], {
      cwd: ROOT,
      stdout: 'pipe',
      stderr: 'pipe',
      forceKillAfter: Duration.millis(SHUTDOWN_GRACE_MS),
    })
  );
  yield* handle.all.pipe(Stream.run(fs.sink(DEV_SERVER_LOG)), Effect.ignore, Effect.forkScoped);
});

const stackEnv = (): Readonly<Record<string, string>> => ({
  ENVIRONMENT: 'production',
  ANONYMOUS_HOURLY_REQUEST_LIMIT: '40',
  STATIC_API_KEY_INTERNAL: process.env['STATIC_API_KEY_INTERNAL'] ?? STACK_STATIC_API_KEY_INTERNAL,
  STATIC_API_KEY_FULL: process.env['STATIC_API_KEY_FULL'] ?? STACK_STATIC_API_KEY_FULL,
  STATIC_API_KEY_MCP: process.env['STATIC_API_KEY_MCP'] ?? STACK_STATIC_API_KEY_MCP,
  OAUTH_STATE_SECRET: process.env['OAUTH_STATE_SECRET'] ?? STACK_OAUTH_STATE_SECRET,
  CURSOR_SECRET: process.env['CURSOR_SECRET'] ?? STACK_CURSOR_SECRET,
  GRAFANA_ADMIN_PASSWORD: process.env['GRAFANA_ADMIN_PASSWORD'] ?? STACK_GRAFANA_PASSWORD,
});

const startStack = Effect.gen(function* () {
  const env = stackEnv();
  const running = yield* runningServices;
  const restore = DEV_CONTAINERS.filter((service) => running.includes(service));
  yield* Effect.acquireRelease(
    run(['./scripts/dev/compose.sh', 'up', '-d', '--build', '--wait'], { env }).pipe(
      Effect.mapError(() => new CheckFailed({ message: red('stack did not come up') }))
    ),
    () =>
      Effect.ignore(capture(['./scripts/dev/compose.sh', 'down'], { env })).pipe(
        Effect.andThen(
          restore.length === 0
            ? Effect.void
            : Effect.ignore(capture(['./scripts/dev/compose.sh', 'up', '-d', '--wait', ...restore]))
        )
      )
  );
});

const startSurface = Effect.gen(function* () {
  if (SURFACE.name === 'dev') {
    const webUp = yield* answers(`${WEB}/`);
    const apiUp = yield* answers(`${API}/`);
    const mcpUp = yield* answers(`${MCP}/healthz`);
    if (webUp && apiUp && mcpUp) {
      return yield* Console.log(
        dim('reusing the dev server that is already running, and leaving it running')
      );
    }
    return yield* startDevServer;
  }
  if (SURFACE.name === 'stack') return yield* startStack;
});

const ready = (name: string, url: string) =>
  waitForServer(url).pipe(
    Effect.mapError(
      (error) => new CheckFailed({ message: red(` ${describeUnready(name, error)}`) })
    )
  );

const waitForDev = Effect.gen(function* () {
  yield* Effect.sync(() => process.stdout.write('Started smoking...'));
  yield* Effect.all(
    [ready('web', `${WEB}/`), ready('api', `${API}/`), ready('mcp', `${MCP}/healthz`)],
    {
      concurrency: 'unbounded',
    }
  );
  yield* Effect.sync(() => process.stdout.write(' running...\n'));
});

const printed = <R>(outcomes: Effect.Effect<readonly Outcome[], never, R>) =>
  outcomes.pipe(Effect.tap((list) => Effect.forEach(list, outcomeLine, { discard: true })));

function localesOf(body: string): ReadonlySet<string> {
  const parsed = parseJsonObject(body);
  if (Result.isFailure(parsed)) return new Set();
  const data = parsed.success['data'];
  if (!Array.isArray(data)) return new Set();
  return new Set(
    data.flatMap((entry: unknown) =>
      typeof entry === 'object' &&
      entry !== null &&
      'locale' in entry &&
      typeof entry.locale === 'string'
        ? [entry.locale]
        : []
    )
  );
}

const publishedLocales = Effect.gen(function* () {
  const url = `${API}/v1/locales`;
  const result = yield* Effect.result(fetchWireResilient(url, REQUEST_TIMEOUT_MS, smokeInit(url)));
  return Result.isSuccess(result) && result.success.status === 200
    ? localesOf(result.success.body)
    : new Set<string>();
});

const runSuites = (suiteFilter: Option.Option<string>, published: ReadonlySet<string>) =>
  Effect.forEach(
    SUITES.filter((suite) => Option.isNone(suiteFilter) || suite.name === suiteFilter.value),
    (suite) =>
      Effect.gen(function* () {
        const visible = suite.probes.filter((probe) => probeSurfaces(probe).includes(SURFACE.name));
        if (visible.length === 0) {
          yield* Console.log(
            `\n${cyan('[')} ${bold(suite.name)} ${cyan(']')}  ${dim(`(no probes on ${SURFACE.name})`)}`
          );
          return [];
        }
        yield* heading(suite.name);
        return yield* printed(
          Effect.forEach(
            withDefaultCheck(visible),
            (probe) => {
              const reason = skipReason(probe, published);
              return reason === null
                ? runProbe(probe)
                : Effect.succeed(skip(probe.note, probe.url, reason));
            },
            { concurrency: suite.serial === true ? 1 : CONCURRENCY }
          )
        );
      })
  ).pipe(Effect.map((lists) => lists.flat()));

const runShapes = Effect.gen(function* () {
  yield* heading('differential checks (the param actually takes effect)');
  const diffs = yield* printed(
    Effect.forEach(differentials, runDifferential, {
      concurrency: Math.min(CONCURRENCY, differentials.length),
    })
  );
  yield* heading('conditional GET (ETag → 304)');
  const conds = yield* printed(
    Effect.forEach(conditionals, runConditional, {
      concurrency: Math.min(CONCURRENCY, conditionals.length),
    })
  );
  return [...diffs, ...conds];
});

const sequential = <A, R>(
  items: readonly A[],
  probe: (item: A) => Effect.Effect<Outcome, never, R>
) => printed(Effect.forEach(items, probe));

const skipped = (
  items: readonly { readonly note: string; readonly url: string }[],
  reason: string
) => printed(Effect.succeed(items.map((item) => skip(item.note, item.url, reason))));

const BUILD_ASSET = /\/_astro\/[^"'\s)]+\.(?:css|js)/;
const BUILD_ASSET_NOTE = 'a build asset the homepage names is served immutable';

const runBuildAsset = Effect.gen(function* () {
  const home = `${WEB}/`;
  const started = yield* Clock.currentTimeMillis;
  const page = yield* Effect.result(fetchWireResilient(home, REQUEST_TIMEOUT_MS, smokeInit(home)));
  if (Result.isFailure(page))
    return fail(BUILD_ASSET_NOTE, home, yield* elapsedSince(started), page.failure.message);
  const path = BUILD_ASSET.exec(page.success.body)?.[0];
  if (path === undefined)
    return fail(
      BUILD_ASSET_NOTE,
      home,
      yield* elapsedSince(started),
      'the homepage names no /_astro/ asset'
    );
  const url = `${WEB}${path}`;
  const asset = yield* Effect.result(fetchWireResilient(url, REQUEST_TIMEOUT_MS, smokeInit(url)));
  const ms = yield* elapsedSince(started);
  if (Result.isFailure(asset)) return fail(BUILD_ASSET_NOTE, url, ms, asset.failure.message);
  if (asset.success.status !== 200)
    return fail(BUILD_ASSET_NOTE, url, ms, `returned ${asset.success.status}`);
  const cacheControl = asset.success.res.headers.get('cache-control') ?? '';
  return cacheControl.includes('immutable') && cacheControl.includes('max-age=31536000')
    ? pass(BUILD_ASSET_NOTE, url, ms)
    : fail(BUILD_ASSET_NOTE, url, ms, `Cache-Control "${cacheControl}" is not a year, immutable`);
});

const runCaches = Effect.gen(function* () {
  yield* heading('build assets');
  const assets =
    SURFACE.name === 'dev'
      ? [skip(BUILD_ASSET_NOTE, `${WEB}/`, 'the dev server serves unbuilt sources')]
      : [yield* runBuildAsset];
  yield* Effect.forEach(assets, outcomeLine, { discard: true });
  if (SURFACE.name !== 'stack') {
    return [
      ...assets,
      ...(yield* skipped(
        [...strayQueryPages, ...caseSplitQueryPages, ...strayQueryRedirects, ...repeatedSearches],
        'stack-only; it reads the origin nginx cache status'
      )),
      ...(yield* skipped(limitBursts, 'stack-only; never burst a live site')),
    ];
  }
  yield* heading('page cache (a stray query string shares the entry)');
  const pages = yield* sequential(strayQueryPages, runStrayQueryPage);
  const caseSplit = yield* sequential(caseSplitQueryPages, runCaseSplitQuery);
  const redirects = yield* sequential(strayQueryRedirects, runStrayQueryRedirect);
  yield* heading('search cache (a repeated search is a hit)');
  const searches = yield* sequential(repeatedSearches, runRepeatedSearch);
  yield* heading('origin request limits');
  const bursts = yield* sequential(limitBursts, runLimitBurst);
  return [...assets, ...pages, ...caseSplit, ...redirects, ...searches, ...bursts];
});

const runAnonymous = Effect.gen(function* () {
  if (SURFACE.name !== 'prod')
    return yield* skipped(anonymousBursts, 'prod-only; enforcement is off elsewhere');
  yield* heading('anonymous client request limit');
  return yield* sequential(anonymousBursts, runAnonymousBurst);
});

const LATENCY_SAMPLES = 5;

const runLatency = Effect.gen(function* () {
  yield* heading(`latency budgets${LATENCY_DISABLED ? ' (disabled)' : ''}`);
  return yield* printed(
    Effect.forEach(latencyTargets, (target) =>
      Effect.gen(function* () {
        const budget = target.budgets[SURFACE.name];
        yield* Effect.ignore(
          fetchWireResilient(target.url, REQUEST_TIMEOUT_MS, smokeInit(target.url))
        );
        const samples = yield* Effect.replicateEffect(
          Effect.timed(
            Effect.result(fetchWireResilient(target.url, REQUEST_TIMEOUT_MS, smokeInit(target.url)))
          ),
          LATENCY_SAMPLES
        );
        const failures = samples.flatMap(([duration, result]) =>
          Result.isFailure(result)
            ? [
                fail(
                  target.id,
                  target.url,
                  Duration.toMillis(duration),
                  `${result.failure.kind}: ${result.failure.message}`
                ),
              ]
            : []
        );
        const times = samples
          .map(([duration, result]) =>
            Result.isFailure(result) ? Number.POSITIVE_INFINITY : Duration.toMillis(duration)
          )
          .toSorted((a, b) => a - b);
        const p95 = times[LATENCY_SAMPLES - 1] ?? Number.POSITIVE_INFINITY;
        const check = latencyCheck(p95, budget);
        return [
          ...failures,
          Result.isFailure(check)
            ? fail(target.id, target.url, p95, check.failure)
            : pass(target.id, target.url, p95),
        ];
      })
    ).pipe(Effect.map((lists) => lists.flat()))
  );
});

const runObservability = Effect.gen(function* () {
  if (SURFACE.grafana === null) return [];
  yield* heading('observability');
  const password = process.env['GRAFANA_ADMIN_PASSWORD'] ?? STACK_GRAFANA_PASSWORD;
  return yield* printed(
    observabilityChecks(SURFACE.grafana, password).pipe(
      Effect.map((results) =>
        results.map((result) =>
          result.failure === null
            ? pass(result.note, result.url, result.ms)
            : fail(result.note, result.url, result.ms, result.failure)
        )
      ),
      Effect.catch((error) =>
        Effect.succeed([fail('observability', SURFACE.grafana ?? '', 0, error.message)])
      )
    )
  );
});

const runTrips = Effect.gen(function* () {
  if (SURFACE.grafana === null) return [];
  yield* heading('round trips');
  const password = process.env['GRAFANA_ADMIN_PASSWORD'] ?? STACK_GRAFANA_PASSWORD;
  return yield* printed(
    tripChecks(WEB, SURFACE.grafana, password).pipe(
      Effect.map((results) =>
        results.map((result) =>
          result.failure === null
            ? pass(result.note, result.url, result.ms)
            : fail(result.note, result.url, result.ms, result.failure)
        )
      ),
      Effect.catch((error) =>
        Effect.succeed([fail('round trips', SURFACE.grafana ?? '', 0, error.message)])
      )
    )
  );
});

const conformanceStep = (label: string, args: readonly string[]) =>
  Effect.gen(function* () {
    yield* Console.log(`\n${cyan('\u2014')} ${bold(label)} ${cyan('\u2014')}`);
    return yield* exitCodeOf(['bun', 'scripts/api/conformance.ts', ...args]);
  });

const runConformance = Effect.gen(function* () {
  if (SURFACE.name === 'stack') {
    yield* Console.log(
      `\n${cyan('\u2014')} ${bold('openapi conformance')} ${cyan('\u2014')} ${dim('(skipped: covered by api-contract through the gateway)')}`
    );
    return;
  }
  const conformance = yield* conformanceStep('openapi conformance', [
    SURFACE.name === 'prod' ? 'prod' : 'dev',
  ]);
  if (conformance !== 0)
    return yield* new CheckFailed({ message: red('\nopenapi conformance failed') });
  if (SURFACE.name !== 'dev') return;
  const fuzz = yield* conformanceStep('openapi fuzz', ['dev', '--fuzz']);
  if (fuzz !== 0) return yield* new CheckFailed({ message: red('\nopenapi fuzz failed') });
});

const summarize = (outcomes: readonly Outcome[], totalMs: number) =>
  Effect.gen(function* () {
    const passed = outcomes.filter((o) => o.verdict === 'pass');
    const failed = outcomes.filter((o) => o.verdict === 'fail');
    const skippedCount = outcomes.filter((o) => o.verdict === 'skip').length;
    const ran = passed.length + failed.length;
    const slowest = outcomes
      .filter((o) => o.verdict !== 'skip')
      .toSorted((a, b) => b.ms - a.ms)
      .slice(0, 10);
    if (slowest.length > 0) {
      yield* Console.log(
        [
          `\n${bold('slowest:')}`,
          ...slowest.map((o) => `  ${dim(`${o.ms.toFixed(0).padStart(5)}ms`)}  ${o.note}`),
        ].join('\n')
      );
    }
    const secs = (totalMs / 1000).toFixed(1);
    const skipNote = skippedCount > 0 ? ` (${skippedCount} skipped)` : '';
    if (failed.length > 0) {
      return yield* new CheckFailed({
        message: [
          `\n${red(bold(`${failed.length}/${ran} failed`))}${dim(skipNote)} in ${secs}s:`,
          ...failed.map((f) => `  ${red('•')} ${f.note}: ${f.detail}`),
        ].join('\n'),
      });
    }
    yield* Console.log(`\n${green(bold(`${ran}/${ran} passed`))}${dim(skipNote)} in ${secs}s`);
  });

const smoke = Command.make(
  'smoke',
  {
    surface: Argument.Literals('surface', ALL_SURFACES).pipe(
      Argument.withDescription('Where to run (default: SMOKE_SURFACE, or dev)'),
      Argument.optional
    ),
    suite: Flag.String('suite').pipe(Flag.withDescription('Run only this suite'), Flag.optional),
  },
  Effect.fn(function* ({ suite }) {
    if (Result.isFailure(SURFACE_SELECTION)) {
      return yield* new UsageError({ message: SURFACE_SELECTION.failure });
    }
    yield* Console.log(`Smoke surface: ${bold(SURFACE.name)} (web ${WEB}, api ${API})`);
    const started = yield* Clock.currentTimeMillis;
    const outcomes = yield* Effect.scoped(
      Effect.gen(function* () {
        if (SURFACE.manageServer) yield* startSurface;
        if (SURFACE.name === 'dev') yield* waitForDev;
        if (SURFACE.manageServer) yield* warmSearch;
        const trips = Option.isNone(suite) || suite.value === 'round-trips' ? yield* runTrips : [];
        const all = [
          ...trips,
          ...(yield* runSuites(suite, yield* publishedLocales)),
          ...(yield* runShapes),
          ...(yield* runCaches),
          ...(yield* runAnonymous),
          ...(yield* runLatency),
          ...(yield* runObservability),
        ];
        const totalMs = yield* elapsedSince(started);
        yield* runConformance;
        return { all, totalMs };
      })
    );
    yield* summarize(outcomes.all, outcomes.totalMs);
  })
);

runScript(Command.run(smoke, { version: '1' }));
