import { Clock, Duration, Effect, FileSystem, Schema } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';

import { readJson } from '../lib/json';

const DASHBOARD_DIR = `${import.meta.dir}/../../apps/observability/grafana/dashboards`;
const UIDS = [
  'health',
  'latency',
  'logs',
  'resources',
  'search-latency',
  'slo',
  'statements',
  'web-nginx',
] as const;
const RULE_UIDS = [
  'accounts-backup',
  'api-down',
  'api-latency-burn',
  'container-memory',
  'disk',
  'error-rate',
  'mcp-down',
  'mcp-hourly-limit',
  'mcp-refusals',
  'pipeline-down',
  'postgres-down',
  'search-latency-burn',
  'telemetry-dropped',
  'web-down',
  'web-latency-burn',
] as const;
const WAIT_MS = 90_000;
const POLL_MS = 3_000;

type ObservabilityResult = {
  readonly note: string;
  readonly url: string;
  readonly ms: number;
  readonly failure: string | null;
};

type Vector = readonly {
  readonly metric: Readonly<Record<string, string>>;
  readonly value: readonly [number, string];
}[];

const Labels = Schema.Record(Schema.String, Schema.String);

const PrometheusBody = Schema.Struct({
  status: Schema.String,
  error: Schema.optionalKey(Schema.String),
  data: Schema.optionalKey(
    Schema.Struct({
      result: Schema.Array(
        Schema.Struct({ metric: Labels, value: Schema.Tuple([Schema.Number, Schema.String]) })
      ),
    })
  ),
});

const LokiBody = Schema.Struct({
  status: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  data: Schema.optionalKey(
    Schema.Struct({
      result: Schema.Array(
        Schema.Struct({
          metric: Schema.optionalKey(Labels),
          values: Schema.optionalKey(
            Schema.Array(
              Schema.Tuple([Schema.Union([Schema.Number, Schema.String]), Schema.String])
            )
          ),
        })
      ),
    })
  ),
});

const TempoBody = Schema.Struct({ traces: Schema.optionalKey(Schema.Array(Schema.Unknown)) });

const TargetsBody = Schema.Struct({
  data: Schema.Struct({
    activeTargets: Schema.Array(
      Schema.Struct({ labels: Labels, health: Schema.String, lastError: Schema.String })
    ),
  }),
});

const DashboardList = Schema.Array(Schema.Struct({ uid: Schema.String }));

type Grafana = { readonly url: string; readonly headers: Readonly<Record<string, string>> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export type DashboardQuery = { readonly datasource: string; readonly expr: string };

function datasourceUid(holder: Record<string, unknown>): string | undefined {
  const datasource: unknown = holder['datasource'];
  return isRecord(datasource) && typeof datasource['uid'] === 'string'
    ? datasource['uid']
    : undefined;
}

function panelQueries(panels: unknown): DashboardQuery[] {
  if (!Array.isArray(panels)) return [];
  return panels.flatMap((panel: unknown) => {
    if (!isRecord(panel)) return [];
    const targets: unknown = panel['targets'];
    const own = Array.isArray(targets)
      ? targets.flatMap((target: unknown) =>
          isRecord(target) && typeof target['expr'] === 'string'
            ? [
                {
                  datasource: datasourceUid(target) ?? datasourceUid(panel) ?? 'prometheus',
                  expr: target['expr'],
                },
              ]
            : []
        )
      : [];
    return [...own, ...panelQueries(panel['panels'])];
  });
}

export function dashboardQueries(dashboard: unknown): DashboardQuery[] {
  return isRecord(dashboard) ? panelQueries(dashboard['panels']) : [];
}

export type RuleQuery = { readonly uid: string; readonly expr: string };

export function ruleQueries(rules: unknown): RuleQuery[] {
  if (!Array.isArray(rules)) return [];
  return rules.flatMap((rule: unknown) => {
    if (!isRecord(rule) || typeof rule['uid'] !== 'string' || !Array.isArray(rule['data'])) {
      return [];
    }
    const uid = rule['uid'];
    return rule['data'].flatMap((step: unknown) => {
      if (!isRecord(step) || step['datasourceUid'] !== 'prometheus' || !isRecord(step['model'])) {
        return [];
      }
      const expr = step['model']['expr'];
      return typeof expr === 'string' ? [{ uid, expr }] : [];
    });
  });
}

export function substituteVariables(expr: string): string {
  return expr
    .replaceAll('$__rate_interval', '1m')
    .replaceAll('$__auto', '1m')
    .replaceAll('$__range', '1h')
    .replaceAll('$route', '.+')
    .replaceAll('$status', '.+');
}

const getJson = <S extends Schema.Top>(grafana: Grafana, url: string, schema: S) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.get(url, { headers: grafana.headers });
    const body = yield* HttpClientResponse.schemaBodyJson(schema)(response);
    return { status: response.status, body };
  });

type QueryResult = { readonly vector: Vector; readonly error: string | null };

const query = (grafana: Grafana, expr: string) =>
  getJson(
    grafana,
    `${grafana.url}/api/datasources/proxy/uid/prometheus/api/v1/query?query=${encodeURIComponent(expr)}`,
    PrometheusBody
  ).pipe(
    Effect.map(({ status, body }): QueryResult =>
      body.status === 'success'
        ? { vector: body.data?.result ?? [], error: null }
        : { vector: [], error: body.error ?? `status ${status}` }
    )
  );

const lokiQuery = (grafana: Grafana, expr: string) =>
  Effect.gen(function* () {
    const nowMs = yield* Clock.currentTimeMillis;
    const end = nowMs * 1_000_000;
    const start = end - 3_600_000 * 1_000_000;
    const { status, body } = yield* getJson(
      grafana,
      `${grafana.url}/api/datasources/proxy/uid/loki/loki/api/v1/query_range?query=${encodeURIComponent(expr)}&start=${start}&end=${end}&step=3600&limit=1`,
      LokiBody
    );
    if (body.status !== 'success') {
      return {
        vector: [],
        error: body.error ?? body.message ?? `status ${status}`,
      } satisfies QueryResult;
    }
    const vector = (body.data?.result ?? []).map((series) => {
      const last = series.values?.at(-1) ?? [nowMs / 1000, '0'];
      return { metric: series.metric ?? {}, value: [Number(last[0]), last[1]] as const };
    });
    return { vector, error: null } satisfies QueryResult;
  });

const tempoTraceFound = (grafana: Grafana, traceql: string) =>
  Effect.gen(function* () {
    const end = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.get(
      `${grafana.url}/api/datasources/proxy/uid/tempo/api/search?q=${encodeURIComponent(traceql)}&start=${end - 3600}&end=${end}&limit=1`,
      { headers: grafana.headers }
    );
    if (response.status < 200 || response.status >= 300) {
      return `status ${response.status}: ${yield* response.text}`;
    }
    const body = yield* HttpClientResponse.schemaBodyJson(TempoBody)(response);
    return (body.traces?.length ?? 0) > 0 ? null : 'no trace matched';
  });

type Attempt = Effect.Effect<string | null, { readonly message: string }, HttpClient.HttpClient>;

const eventually = (note: string, url: string, attempt: Attempt) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const once = attempt.pipe(Effect.catch((error) => Effect.succeed(error.message)));
    const loop = (): Effect.Effect<string | null, never, HttpClient.HttpClient> =>
      once.pipe(
        Effect.flatMap((failure) =>
          failure === null
            ? Effect.succeed(null)
            : Clock.currentTimeMillis.pipe(
                Effect.flatMap((now) =>
                  now - started >= WAIT_MS
                    ? Effect.succeed(failure)
                    : Effect.sleep(Duration.millis(POLL_MS)).pipe(Effect.andThen(loop()))
                )
              )
        )
      );
    const failure = yield* loop();
    const ended = yield* Clock.currentTimeMillis;
    return { note, url, ms: ended - started, failure } satisfies ObservabilityResult;
  });

const positive = (
  grafana: Grafana,
  note: string,
  expr: string,
  datasource: 'prometheus' | 'loki' = 'prometheus'
) =>
  eventually(
    note,
    expr,
    (datasource === 'loki' ? lokiQuery(grafana, expr) : query(grafana, expr)).pipe(
      Effect.map(({ vector, error }) => {
        if (error !== null) return error;
        const raw = vector[0]?.value[1];
        return Number(raw ?? Number.NaN) > 0
          ? null
          : `expected a positive value, got ${raw ?? 'no data'}`;
      })
    )
  );

const everyTargetUp = (grafana: Grafana) =>
  getJson(
    grafana,
    `${grafana.url}/api/datasources/proxy/uid/prometheus/api/v1/targets`,
    TargetsBody
  ).pipe(
    Effect.map(({ body }) => {
      const down = body.data.activeTargets.filter((target) => target.health !== 'up');
      return down.length === 0
        ? null
        : down
            .map(
              (target) =>
                `${target.labels['job']} ${target.labels['instance']}: ${target.health} ${target.lastError}`
            )
            .join('; ');
    })
  );

const dashboardsProvisioned = (grafana: Grafana) =>
  getJson(grafana, `${grafana.url}/api/search?type=dash-db`, DashboardList).pipe(
    Effect.map(({ body }) => {
      const found = body.map((dashboard) => dashboard.uid).toSorted();
      return UIDS.every((uid) => found.includes(uid)) ? null : `found ${found.join(', ')}`;
    })
  );

const timedFailures = (
  note: string,
  url: string,
  errors: Effect.Effect<
    readonly string[],
    { readonly message: string },
    HttpClient.HttpClient | FileSystem.FileSystem
  >
) =>
  Effect.gen(function* () {
    const started = yield* Clock.currentTimeMillis;
    const found = yield* errors.pipe(Effect.catch((error) => Effect.succeed([error.message])));
    const ended = yield* Clock.currentTimeMillis;
    return {
      note,
      url,
      ms: ended - started,
      failure: found.length === 0 ? null : found.join('\n'),
    } satisfies ObservabilityResult;
  });

const everyAlertRuleEvaluates = (grafana: Grafana) =>
  timedFailures(
    'every alert rule is provisioned and its query evaluates',
    '/api/v1/provisioning/alert-rules',
    Effect.gen(function* () {
      const { body } = yield* getJson(
        grafana,
        `${grafana.url}/api/v1/provisioning/alert-rules`,
        Schema.Unknown
      );
      const queries = ruleQueries(body);
      const found = queries.map((rule) => rule.uid).toSorted();
      const missing = RULE_UIDS.every((uid) => found.includes(uid))
        ? []
        : [`found rules ${found.join(', ')}`];
      const errors = yield* Effect.forEach(queries, ({ uid, expr }) =>
        query(grafana, expr).pipe(
          Effect.map(({ error }) => (error === null ? [] : [`${uid}: ${error}`]))
        )
      );
      return [...missing, ...errors.flat()];
    })
  );

const everyQueryEvaluates = (grafana: Grafana, file: string) =>
  timedFailures(
    `every query in ${file} evaluates`,
    file,
    Effect.gen(function* () {
      const dashboard = yield* readJson(Schema.Unknown, `${DASHBOARD_DIR}/${file}`);
      const errors = yield* Effect.forEach(dashboardQueries(dashboard), ({ datasource, expr }) => {
        const substituted = substituteVariables(expr);
        return (
          datasource === 'loki' ? lokiQuery(grafana, substituted) : query(grafana, substituted)
        ).pipe(
          Effect.map(({ error }) => (error === null ? [] : [`${datasource}: ${expr}: ${error}`]))
        );
      });
      return errors.flat();
    })
  );

const POSITIVE_CHECKS: readonly (readonly [string, string, ('prometheus' | 'loki')?])[] = [
  [
    'api requests are recorded',
    'histogram_count(sum(http_server_request_duration_seconds{job="api"}))',
  ],
  [
    'website renders are pushed',
    'histogram_count(sum(http_server_request_duration_seconds{job="web"}))',
  ],
  ['mcp tool calls are recorded', 'histogram_count(sum(mcp_tool_call_duration_seconds))'],
  ['mcp admissions are recorded', 'sum(mcp_rate_limit_admitted_total)'],
  ['searches are recorded', 'histogram_count(sum(db_client_operation_duration_seconds))'],
  ['postgres is up for the exporter', 'max(pg_up)'],
  [
    'statement text joins its timing',
    'count(pg_stat_statements_seconds_total * on (queryid) group_left (query) max by (queryid, query) (pg_stat_statements_query_id))',
  ],
  ['all three health probes succeed', 'min(probe_success) * count(probe_success) - 2'],
  ['container memory and limits arrive', 'count(container_spec_memory_limit_bytes{name!=""} > 0)'],
  ['host memory arrives', 'max(node_memory_MemTotal_bytes)'],
  [
    'the website nginx log reaches loki as JSON',
    'sum(count_over_time({service="web"} |= `"source":"nginx"` | json | __error__="" | request_seconds >= 0 [1h]))',
    'loki',
  ],
  [
    'the website nginx log carries the request id from the gateway',
    'sum(count_over_time({service="web"} |= `"source":"nginx"` | json | __error__="" | request_id != "" [1h]))',
    'loki',
  ],
  ['every SLO has its objective recorded', 'count(slo:objective) - 4'],
  ['the SLO rules record the API traffic', 'slo:requests:rate5m{slo="api-availability"}'],
];

export const observabilityChecks = (url: string, password: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const grafana: Grafana = {
      url,
      headers: { Authorization: `Basic ${btoa(`admin:${password}`)}` },
    };
    const first = [
      yield* eventually(
        'grafana has every dashboard',
        `${url}/api/search`,
        dashboardsProvisioned(grafana)
      ),
      yield* eventually('every prometheus target is up', 'api/v1/targets', everyTargetUp(grafana)),
    ];
    const positives = yield* Effect.forEach(POSITIVE_CHECKS, ([note, expr, datasource]) =>
      positive(grafana, note, expr, datasource)
    );
    const traces = [
      yield* eventually(
        'api traces reach tempo with their postgres and search spans',
        'tempo /api/search',
        tempoTraceFound(grafana, '{ resource.service.name = "api" && name = "query" }').pipe(
          Effect.flatMap((found) =>
            found === null
              ? Effect.succeed(null)
              : tempoTraceFound(grafana, '{ resource.service.name = "api" && name = "search" }')
          )
        )
      ),
      yield* eventually(
        'an mcp tool call and its api request share one trace',
        'tempo /api/search',
        tempoTraceFound(
          grafana,
          '{ resource.service.name = "mcp" } >> { resource.service.name = "api" }'
        )
      ),
      yield* everyAlertRuleEvaluates(grafana),
    ];
    const files = (yield* fs.readDirectory(DASHBOARD_DIR))
      .filter((file) => file.endsWith('.json'))
      .toSorted();
    const dashboards = yield* Effect.forEach(files, (file) => everyQueryEvaluates(grafana, file));
    return [...first, ...positives, ...traces, ...dashboards];
  });
