import { Duration, Effect, Ref, Schedule, Schema } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientRequest } from 'effect/http';

import { SURFACE } from './target';

import type { WireHead } from './types';

const STARTUP_TIMEOUT_MS = 120_000;
export const REQUEST_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 250;
const POLL_FETCH_MS = 500;
const PROD_MAX_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 300;

export class FetchError extends Schema.TaggedError<FetchError>()('FetchError', {
  kind: Schema.Literals(['network', 'timeout']),
  message: Schema.String,
}) {}

export type WireInit = {
  readonly method?: string;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly redirect?: 'manual' | 'follow';
};

export type WireResponse = {
  readonly status: number;
  readonly body: string;
  readonly res: WireHead;
};

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
type Method = (typeof METHODS)[number];
const toMethod = (method: string | undefined): Method =>
  METHODS.find((known) => known === (method ?? 'GET').toUpperCase()) ?? 'GET';

const contentTypeOf = (headers: WireInit['headers']): string | undefined =>
  Object.entries(headers ?? {}).find(([name]) => name.toLowerCase() === 'content-type')?.[1];

const buildRequest = (url: string, init: WireInit) => {
  const base = HttpClientRequest.make(toMethod(init.method))(url, {
    headers: init.headers ?? {},
  });
  return init.body === undefined
    ? base
    : HttpClientRequest.bodyText(base, init.body, contentTypeOf(init.headers));
};

export const fetchWire = (
  url: string,
  timeoutMs: number,
  init: WireInit = {}
): Effect.Effect<WireResponse, FetchError, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.execute(buildRequest(url, init));
    const isHead = toMethod(init.method) === 'HEAD';
    const body = isHead ? '' : yield* response.text;
    const headers = new Headers(
      Object.entries(response.headers).flatMap(([name, value]) =>
        value === undefined ? [] : [[name, value] as [string, string]]
      )
    );
    return { status: response.status, body, res: { status: response.status, headers } };
  }).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: init.redirect ?? 'follow' }),
    Effect.timeoutOrElse({
      duration: Duration.millis(timeoutMs),
      orElse: () =>
        Effect.fail(
          new FetchError({ kind: 'timeout', message: `no answer within ${timeoutMs}ms` })
        ),
    }),
    Effect.catchTag('HttpClientError', (error) =>
      Effect.fail(new FetchError({ kind: 'network', message: error.message }))
    )
  );

const isTransient = (wire: WireResponse): boolean => wire.status >= 500;

export const MAX_RETRY_AFTER_SECONDS = 60;

export const retryAfterWait = (wire: WireResponse): Duration.Duration | undefined => {
  const header = wire.res.headers.get('retry-after');
  if (wire.status !== 429 || header === null || header.trim() === '') return undefined;
  const seconds = Number(header);
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= MAX_RETRY_AFTER_SECONDS
    ? Duration.seconds(seconds)
    : undefined;
};

const backoff = (attempt: number) => Effect.sleep(Duration.millis(RETRY_BACKOFF_MS * attempt));

export const fetchWireResilient = (url: string, timeoutMs: number, init: WireInit = {}) => {
  const maxAttempts = SURFACE.manageServer ? 1 : PROD_MAX_ATTEMPTS;
  const attempt = (count: number): Effect.Effect<WireResponse, FetchError, HttpClient.HttpClient> =>
    fetchWire(url, timeoutMs, init).pipe(
      Effect.flatMap((wire) => {
        if (count >= maxAttempts) return Effect.succeed(wire);
        const wait = retryAfterWait(wire);
        if (wait !== undefined) return Effect.sleep(wait).pipe(Effect.andThen(attempt(count + 1)));
        return isTransient(wire)
          ? backoff(count).pipe(Effect.andThen(attempt(count + 1)))
          : Effect.succeed(wire);
      }),
      Effect.catchTag('FetchError', (error) =>
        count < maxAttempts
          ? backoff(count).pipe(Effect.andThen(attempt(count + 1)))
          : Effect.fail(error)
      )
    );
  return attempt(1);
};

export class ServerUnready extends Schema.TaggedError<ServerUnready>()('ServerUnready', {
  lastError: Schema.NullOr(Schema.String),
}) {}

export const waitForServer = (url: string) =>
  Effect.gen(function* () {
    const lastError = yield* Ref.make<string | null>(null);
    const poll = fetchWire(url, POLL_FETCH_MS).pipe(
      Effect.flatMap((wire) =>
        wire.status < 500
          ? Effect.void
          : Effect.fail(new FetchError({ kind: 'network', message: `HTTP ${wire.status}` }))
      ),
      Effect.tapError((error) => Ref.set(lastError, `${error.kind}, ${error.message}`))
    );
    yield* poll.pipe(
      Effect.retry(Schedule.spaced(Duration.millis(POLL_INTERVAL_MS))),
      Effect.timeoutOrElse({
        duration: Duration.millis(STARTUP_TIMEOUT_MS),
        orElse: () =>
          Ref.get(lastError).pipe(
            Effect.flatMap((last) => Effect.fail(new ServerUnready({ lastError: last })))
          ),
      }),
      Effect.mapError((error) =>
        error._tag === 'FetchError'
          ? new ServerUnready({ lastError: `${error.kind}, ${error.message}` })
          : error
      )
    );
  });
