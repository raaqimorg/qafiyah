import { Clock, Duration, Effect, Result, Schema } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';

import { parseJson } from '../lib/json';

import { FIXTURE_POET, WORD_ENDING_FIXTURE } from './fixtures';
import { REQUEST_TIMEOUT_MS, fetchWire } from './http';
import { hostHeader, type Host } from './surfaces';

const WAIT_MS = 60_000;
const POLL_MS = 2_000;
const SETTLE_MS = 30_000;
const RPC_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
  'MCP-Protocol-Version': '2025-06-18',
} as const;

export type TripBudget = {
  readonly note: string;
  readonly host: Exclude<Host, 'www'>;
  readonly path: string;
  readonly tool?: { readonly name: string; readonly arguments: Readonly<Record<string, unknown>> };
  readonly apiCalls: number;
  readonly queries: number;
};

type TripResult = {
  readonly note: string;
  readonly url: string;
  readonly ms: number;
  readonly failure: string | null;
};

const poem = FIXTURE_POET.poems[0];
const searchText = encodeURIComponent('سلام');

const TRIP_WARM_UP = '/about';
const FORMER_POET_SLUG = 'ZVzn';

export const TRIP_BUDGETS: readonly TripBudget[] = [
  { note: 'home page', host: 'web', path: '/', apiCalls: 6, queries: 6 },
  { note: 'poem page', host: 'web', path: `/poems/${poem}`, apiCalls: 1, queries: 5 },
  { note: 'English poem page', host: 'web', path: `/en/poems/${poem}`, apiCalls: 1, queries: 15 },
  { note: 'missing poem page', host: 'web', path: '/poems/zzzzz', apiCalls: 0, queries: 0 },
  { note: 'random poem redirect', host: 'web', path: '/poems/random', apiCalls: 1, queries: 1 },
  { note: 'poets list', host: 'web', path: '/poets', apiCalls: 2, queries: 1 },
  { note: 'poet page', host: 'web', path: `/poets/${FIXTURE_POET.slug}`, apiCalls: 3, queries: 12 },
  {
    note: 'English poet page',
    host: 'web',
    path: `/en/poets/${FIXTURE_POET.slug}`,
    apiCalls: 3,
    queries: 24,
  },
  { note: 'English poets list', host: 'web', path: '/en/poets', apiCalls: 2, queries: 5 },
  {
    note: 'former poet slug redirect',
    host: 'web',
    path: `/poets/${FORMER_POET_SLUG}`,
    apiCalls: 4,
    queries: 6,
  },
  { note: 'taxonomy list', host: 'web', path: '/eras', apiCalls: 1, queries: 1 },
  { note: 'taxonomy page', host: 'web', path: '/eras/jahili', apiCalls: 2, queries: 4 },
  {
    note: 'collection page',
    host: 'web',
    path: '/collections/almuallaqat',
    apiCalls: 2,
    queries: 4,
  },
  { note: 'feelings list', host: 'web', path: '/feelings', apiCalls: 1, queries: 2 },
  { note: 'feeling page', host: 'web', path: '/feelings/alhuzn', apiCalls: 2, queries: 5 },
  { note: 'word endings list', host: 'web', path: '/words', apiCalls: 1, queries: 1 },
  {
    note: 'word ending page',
    host: 'web',
    path: `/words/${WORD_ENDING_FIXTURE.slug}`,
    apiCalls: 2,
    queries: 5,
  },
  { note: 'developers page', host: 'web', path: '/developers', apiCalls: 0, queries: 0 },
  { note: 'privacy page', host: 'web', path: '/privacy', apiCalls: 0, queries: 0 },
  { note: 'terms page', host: 'web', path: '/terms', apiCalls: 0, queries: 0 },
  { note: 'sponsorship page', host: 'web', path: '/sponsorship', apiCalls: 0, queries: 0 },
  { note: 'login page', host: 'web', path: '/login', apiCalls: 0, queries: 0 },
  {
    note: 'website search proxy',
    host: 'web',
    path: `/api/v1/search?query=${searchText}&sections=poems`,
    apiCalls: 1,
    queries: 0,
  },
  {
    note: 'website poet filter proxy',
    host: 'web',
    path: `/api/v1/poems?poet=${FIXTURE_POET.slug}`,
    apiCalls: 1,
    queries: 3,
  },
  { note: 'sitemap index', host: 'web', path: '/sitemap-index.xml', apiCalls: 1, queries: 1 },
  {
    note: 'poem sitemap shard',
    host: 'web',
    path: '/sitemap/poems/1.xml',
    apiCalls: 2,
    queries: 3,
  },
  { note: 'poet sitemap', host: 'web', path: '/sitemap/poets.xml', apiCalls: 1, queries: 2 },
  {
    note: 'taxonomy sitemap',
    host: 'web',
    path: '/sitemap/taxonomies.xml',
    apiCalls: 6,
    queries: 7,
  },
  { note: 'root sitemap', host: 'web', path: '/sitemap/root.xml', apiCalls: 0, queries: 0 },
  { note: 'word sitemap', host: 'web', path: '/sitemap/words.xml', apiCalls: 1, queries: 1 },
  {
    note: 'English pages sitemap',
    host: 'web',
    path: '/sitemap/en/pages.xml',
    apiCalls: 6,
    queries: 17,
  },
  {
    note: 'English poem sitemap shard',
    host: 'web',
    path: '/sitemap/en/poems/1.xml',
    apiCalls: 2,
    queries: 3,
  },
  {
    note: 'English poet sitemap',
    host: 'web',
    path: '/sitemap/en/poets.xml',
    apiCalls: 1,
    queries: 2,
  },
  {
    note: 'English word sitemap',
    host: 'web',
    path: '/sitemap/en/words.xml',
    apiCalls: 1,
    queries: 1,
  },
  { note: 'robots.txt', host: 'web', path: '/robots.txt', apiCalls: 0, queries: 0 },
  { note: 'llms.txt', host: 'web', path: '/llms.txt', apiCalls: 0, queries: 0 },
  { note: 'API poem', host: 'api', path: `/v1/poems/${poem}`, apiCalls: 1, queries: 5 },
  {
    note: 'API search',
    host: 'api',
    path: `/v1/search?query=${searchText}`,
    apiCalls: 1,
    queries: 0,
  },
  {
    note: 'MCP get_poem',
    host: 'mcp',
    path: '/mcp',
    tool: { name: 'get_poem', arguments: { slug: poem } },
    apiCalls: 1,
    queries: 5,
  },
  {
    note: 'MCP search',
    host: 'mcp',
    path: '/mcp',
    tool: { name: 'search', arguments: { query: 'سلام', sections: ['poems'] } },
    apiCalls: 1,
    queries: 0,
  },
];

export const TRIP_EXEMPT: Readonly<Record<string, string>> = {
  'about.astro': 'the warm-up request, which fills the locale cache before the budgets run',
  '404.astro': 'rendered by the missing poem page',
  '500.astro': 'an error page that no request renders on purpose',
  'account/index.astro': 'calls the accounts API, never the corpus API',
  'account/api-keys.ts': 'calls the accounts API, never the corpus API',
  'api/me.ts': 'calls the accounts API only with a session cookie',
  'api/consent.ts': 'answers from the request alone',
  'auth/[provider].ts': 'redirects to the sign-in provider',
  'auth/callback/[provider].ts': 'needs a provider round trip',
  'auth/logout.ts': 'clears cookies',
  'healthz.ts': 'the health check',
  '.well-known/security.txt.ts': 'a generated text file',
};

const NginxLine = Schema.Struct({
  request_id: Schema.String,
  cache_status: Schema.optionalKey(Schema.String),
});

const LokiStreams = Schema.Struct({
  data: Schema.Struct({
    result: Schema.Array(
      Schema.Struct({ values: Schema.Array(Schema.Tuple([Schema.String, Schema.String])) })
    ),
  }),
});

const SpanSet = Schema.Struct({ matched: Schema.Number });

const TempoSearch = Schema.Struct({
  traces: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        spanSets: Schema.optionalKey(Schema.Array(SpanSet)),
        spanSet: Schema.optionalKey(SpanSet),
      })
    )
  ),
});

type LoggedRequest = { readonly requestId: string; readonly cacheStatus: string };

export function loggedRequest(lines: readonly string[]): Result.Result<LoggedRequest, string> {
  const line = lines[0];
  if (line === undefined) return Result.fail('no nginx log line yet');
  return Result.flatMap(
    Result.mapError(parseJson(line), () => 'the nginx log line is not JSON'),
    (parsed) =>
      Result.mapError(
        Result.map(Schema.decodeUnknownResult(NginxLine)(parsed), (decoded) => ({
          requestId: decoded.request_id,
          cacheStatus: decoded.cache_status ?? '',
        })),
        () => 'the nginx log line has no request_id'
      )
  );
}

export function matchedSpans(found: typeof TempoSearch.Type): number {
  return (found.traces ?? []).reduce(
    (total, trace) =>
      total +
      (trace.spanSets ?? (trace.spanSet === undefined ? [] : [trace.spanSet])).reduce(
        (sum, set) => sum + set.matched,
        0
      ),
    0
  );
}

export function tripQueries(host: TripBudget['host'], requestId: string) {
  const entry =
    host === 'mcp'
      ? `{ resource.service.name = "mcp" && span.request_id = "${requestId}" } >> `
      : '';
  const api = `{ resource.service.name = "api" && span.request_id = "${requestId}" && kind = server }`;
  return host === 'mcp'
    ? {
        apiCalls: `${entry}{ resource.service.name = "api" && kind = server }`,
        queries: `${entry}{ resource.service.name = "api" && name = "query" }`,
        poolChecks: `${entry}{ resource.service.name = "api" && name = "pool check" }`,
      }
    : {
        apiCalls: api,
        queries: `${api} >> { name = "query" }`,
        poolChecks: `${api} >> { name = "pool check" }`,
      };
}

type Grafana = { readonly url: string; readonly headers: Readonly<Record<string, string>> };

const getJson = <S extends Schema.Top>(grafana: Grafana, path: string, schema: S) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.get(`${grafana.url}${path}`, { headers: grafana.headers });
    return yield* HttpClientResponse.schemaBodyJson(schema)(response);
  });

const findLogged = (grafana: Grafana, agent: string, sinceSeconds: number) =>
  Effect.gen(function* () {
    const nowSeconds = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const expr = `{service="web"} |= \`"source":"nginx"\` |= \`"user_agent":"${agent}"\``;
    const body = yield* getJson(
      grafana,
      `/api/datasources/proxy/uid/loki/loki/api/v1/query_range?query=${encodeURIComponent(expr)}&start=${sinceSeconds}000000000&end=${nowSeconds + 1}000000000&limit=5`,
      LokiStreams
    );
    return loggedRequest(
      body.data.result.flatMap((stream) => stream.values.map(([, line]) => line))
    );
  });

const countSpans = (grafana: Grafana, traceql: string) =>
  Effect.gen(function* () {
    const nowSeconds = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const body = yield* getJson(
      grafana,
      `/api/datasources/proxy/uid/tempo/api/search?q=${encodeURIComponent(traceql)}&start=${nowSeconds - 3600}&end=${nowSeconds}&limit=100&spss=100`,
      TempoSearch
    );
    return matchedSpans(body);
  });

const send = (base: string, budget: TripBudget, agent: string) => {
  const headers = { Host: hostHeader(budget.host), 'User-Agent': agent, 'X-Verified-Bot': 'true' };
  if (budget.tool === undefined)
    return fetchWire(`${base}${budget.path}`, REQUEST_TIMEOUT_MS, { headers, redirect: 'manual' });
  return fetchWire(`${base}${budget.path}`, REQUEST_TIMEOUT_MS, {
    method: 'POST',
    headers: { ...headers, ...RPC_HEADERS },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: budget.tool }),
  });
};

type Counts = { readonly apiCalls: number; readonly queries: number };

const settledCounts = (grafana: Grafana, budget: TripBudget, requestId: string) =>
  Effect.gen(function* () {
    const traceql = tripQueries(budget.host, requestId);
    const read = Effect.all({
      apiCalls: countSpans(grafana, traceql.apiCalls),
      queries: countSpans(grafana, traceql.queries),
      poolChecks: countSpans(grafana, traceql.poolChecks),
    }).pipe(
      Effect.map(({ apiCalls, queries, poolChecks }) => ({
        apiCalls,
        queries: queries - poolChecks,
      }))
    );
    const started = yield* Clock.currentTimeMillis;
    let last: Counts = yield* read;
    for (;;) {
      yield* Effect.sleep(Duration.millis(POLL_MS));
      const next = yield* read;
      const reached = next.apiCalls >= budget.apiCalls && next.queries >= budget.queries;
      const stable = next.apiCalls === last.apiCalls && next.queries === last.queries;
      const timedOut = (yield* Clock.currentTimeMillis) - started >= WAIT_MS;
      if ((reached && stable) || timedOut) return next;
      last = next;
    }
  });

const verdict = (budget: TripBudget, logged: LoggedRequest, counts: Counts): string | null => {
  if (logged.cacheStatus === 'HIT') return 'served from the nginx cache, so nothing was counted';
  const off = [
    counts.apiCalls === budget.apiCalls
      ? null
      : `${counts.apiCalls} API calls, budget ${budget.apiCalls}`,
    counts.queries === budget.queries
      ? null
      : `${counts.queries} database queries, budget ${budget.queries}`,
  ].filter((part) => part !== null);
  return off.length === 0 ? null : off.join('; ');
};

const evaluate = (
  grafana: Grafana,
  base: string,
  budget: TripBudget,
  agent: string,
  since: number
) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const url = `${base}${budget.path}`;
    const deadline = started + WAIT_MS;
    let logged = yield* findLogged(grafana, agent, since);
    while (Result.isFailure(logged) && (yield* Clock.currentTimeMillis) < deadline) {
      yield* Effect.sleep(Duration.millis(POLL_MS));
      logged = yield* findLogged(grafana, agent, since);
    }
    if (Result.isFailure(logged)) {
      return { note: budget.note, url, ms: WAIT_MS, failure: logged.failure } satisfies TripResult;
    }
    const counts = yield* settledCounts(grafana, budget, logged.success.requestId);
    const ended = yield* Clock.currentTimeMillis;
    return {
      note: budget.note,
      url,
      ms: ended - started,
      failure: verdict(budget, logged.success, counts),
    } satisfies TripResult;
  });

export const tripChecks = (base: string, grafanaUrl: string, password: string) =>
  Effect.gen(function* () {
    const grafana: Grafana = {
      url: grafanaUrl,
      headers: { Authorization: `Basic ${btoa(`admin:${password}`)}` },
    };
    const run = (yield* Clock.currentTimeMillis).toString(36);
    const since = Math.floor((yield* Clock.currentTimeMillis) / 1000) - 5;
    yield* send(
      base,
      { note: 'warm-up', host: 'web', path: TRIP_WARM_UP, apiCalls: 0, queries: 0 },
      `qafiyah-smoke-trips/${run}-warm`
    );
    const sent = yield* Effect.forEach(TRIP_BUDGETS, (budget, index) => {
      const agent = `qafiyah-smoke-trips/${run}-${index}`;
      return send(base, budget, agent).pipe(Effect.as({ budget, agent }));
    });
    yield* Effect.sleep(Duration.millis(SETTLE_MS));
    return yield* Effect.forEach(
      sent,
      ({ budget, agent }) =>
        evaluate(grafana, base, budget, agent, since).pipe(
          Effect.catch((error) =>
            Effect.succeed({
              note: budget.note,
              url: `${base}${budget.path}`,
              ms: 0,
              failure: error.message,
            } satisfies TripResult)
          )
        ),
      { concurrency: 4 }
    );
  });
