import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { Duration, Effect, Exit, Layer } from 'effect';
import { FetchHttpClient, HttpClient } from 'effect/http';

import { fetchWire, MAX_RETRY_AFTER_SECONDS, retryAfterWait, waitForServer } from './http';

const ClientLayer = Layer.mergeAll(
  FetchHttpClient.layer,
  Layer.succeed(HttpClient.TracerPropagationEnabled, false)
);

const exec = <A, E>(effect: Effect.Effect<A, E, HttpClient.HttpClient>) =>
  Effect.runPromiseExit(effect.pipe(Effect.provide(ClientLayer)));

let server: ReturnType<typeof Bun.serve>;
let base = '';

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch: async (req) => {
      const path = new URL(req.url).pathname;
      if (path === '/slow') await Bun.sleep(500);
      if (path === '/moved') return Response.redirect('/target', 301);
      if (path === '/echo')
        return new Response(req.headers.get('traceparent') ?? 'none', {
          headers: { 'x-seen': req.method },
        });
      return new Response('hello', { status: path === '/missing' ? 404 : 200 });
    },
  });
  base = `http://localhost:${server.port}`;
});

afterAll(() => {
  void server.stop(true);
});

const success = <A>(exit: Exit.Exit<A, unknown>): A | undefined =>
  Exit.isSuccess(exit) ? exit.value : undefined;

const failure = (exit: Exit.Exit<unknown, unknown>): unknown =>
  Exit.isFailure(exit)
    ? exit.cause.reasons.map((reason) => (reason._tag === 'Fail' ? reason.error : reason))[0]
    : undefined;

describe('fetchWire', () => {
  test('returns the status, the body, and the headers', async () => {
    const wire = success(await exec(fetchWire(`${base}/echo`, 1000)));
    expect(wire?.status).toBe(200);
    expect(wire?.res.headers.get('x-seen')).toBe('GET');
  });

  test('sends no trace headers', async () => {
    expect(success(await exec(fetchWire(`${base}/echo`, 1000)))?.body).toBe('none');
  });

  test('passes a 404 through as a response, not an error', async () => {
    expect(success(await exec(fetchWire(`${base}/missing`, 1000)))?.status).toBe(404);
  });

  test('reads no body for HEAD', async () => {
    const wire = success(await exec(fetchWire(`${base}/`, 1000, { method: 'HEAD' })));
    expect(wire).toMatchObject({ status: 200, body: '' });
  });

  test('returns the redirect itself when asked for manual redirects', async () => {
    const wire = success(await exec(fetchWire(`${base}/moved`, 1000, { redirect: 'manual' })));
    expect(wire?.status).toBe(301);
    expect(wire?.res.headers.get('location')).toBe('/target');
  });

  test('fails with a timeout FetchError', async () => {
    expect(failure(await exec(fetchWire(`${base}/slow`, 50)))).toMatchObject({
      _tag: 'FetchError',
      kind: 'timeout',
    });
  });

  test('fails with a network FetchError when nothing listens', async () => {
    expect(failure(await exec(fetchWire('http://localhost:1/', 1000)))).toMatchObject({
      _tag: 'FetchError',
      kind: 'network',
    });
  });
});

describe('waitForServer', () => {
  test('succeeds once the server answers', async () => {
    expect(Exit.isSuccess(await exec(waitForServer(`${base}/`)))).toBe(true);
  });
});

describe('retryAfterWait', () => {
  const wire = (status: number, retryAfter?: string) => ({
    status,
    body: '',
    res: {
      status,
      headers: new Headers(retryAfter === undefined ? {} : { 'retry-after': retryAfter }),
    },
  });
  const seconds = (status: number, retryAfter?: string) => {
    const wait = retryAfterWait(wire(status, retryAfter));
    return wait === undefined ? undefined : Duration.toSeconds(wait);
  };

  test('waits as long as a short Retry-After asks', () => {
    expect(seconds(429, '60')).toBe(60);
  });

  test('does not wait out a long Retry-After, such as an hourly API limit', () => {
    expect(seconds(429, String(MAX_RETRY_AFTER_SECONDS + 1))).toBeUndefined();
  });

  test('does not retry a 429 without a usable Retry-After', () => {
    expect(seconds(429)).toBeUndefined();
    expect(seconds(429, 'soon')).toBeUndefined();
  });

  test('does not retry any other status', () => {
    expect(seconds(503, '5')).toBeUndefined();
  });
});
