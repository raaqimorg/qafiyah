# Observability Agent Guide

This directory is configuration only: the Prometheus, Loki, Tempo, Alloy, and Grafana setup behind the private views of #137. `docker-compose.yml` defines the services. Nothing here builds.

## Shape

- `prometheus.yml`: Prometheus scrapes every 15 seconds.
  - It scrapes every API replica on its metrics port (`dns_sd_configs` on `api:9464`, with native histograms on), and every MCP server replica the same way (`mcp:9464`).
  - It also scrapes postgres_exporter, the `/healthz` probes of `api`, `web`, and `mcp` from blackbox_exporter, Alloy's container (cAdvisor) and host (node exporter) components, Loki, and itself.
  - It does not scrape the website. The website pushes over OTLP to the receiver that `--web.enable-otlp-receiver` turns on.
  - `--enable-feature=created-timestamp-zero-ingestion` stores the start time of each series as a zero sample. So a burst that creates a series (the first errors of a route) is counted.
  - Retention is 15 days or 2 GB, whichever comes first. At 1 GB, the size cap cut history before the 15 days ended.
  - Each scrape job has a `sample_limit` of about three times its largest scrape in production. A scrape over its limit is dropped whole, and the "Telemetry dropped" alert fires. When a job grows on purpose, raise its limit.
  - It also scrapes Tempo (`tempo:3200`).
- `rules.yml` holds the recording rules of the SLOs (see "SLOs"). Prometheus evaluates them every 15 seconds.
- `loki.yml`: Loki runs as one binary, on its own volume, with filesystem storage.
  - It keeps logs for 7 days. The compactor deletes older ones.
  - When it stops, it flushes what it holds in memory to disk (`flush_on_shutdown`). Without this, a restart (a deploy that changes Loki, or a reboot) could lose recent logs. Loki's write-ahead log alone loses the newest lines of any stream that was flushed and created again since its last checkpoint. That checkpoint completes about 10 minutes after a start.
  - The write-ahead log still covers a crash.
  - It accepts at most 500 streams and 5 labels on each stream. Alloy sends 3 labels (`service`, `container`, `service_name`), and about 15 streams. A new label with many values hits the limit, and the "Telemetry dropped" alert fires.
- `tempo.yml`: Tempo runs as one binary, on its own volume, with local storage. It receives traces over OTLP HTTP on `tempo:4318`.
  - The API and the MCP server send every trace. There is no sampling. A load test at 16 requests a second measured 2.85 spans and 0.6 to 2.6 KB of disk for each trace. At the production rate of about 170,000 API requests a day, that is 0.3 to 1.3 GB.
  - It keeps traces for 3 days (`block_retention`), not 7 like the logs. With 7 days, the high end (3.1 GB) would put the disk near its 85% alert. A log line keeps its `trace_id` for the full 7 days.
  - It refuses more than 1 MB a second, 2,000 live traces, or 1 MB in one trace, and counts what it refuses (`tempo_discarded_spans_total`).
  - Its `mem_limit` is 512 MB. At 384 MB, bursts of 37 to 88 page requests a second took its RSS to 98% of the limit in production (2026-12-22 and 2026-12-23).
  - `automemlimit_enabled` sets Go's memory limit to 60% of the `mem_limit` (`automemlimit_ratio`). With the default 80% of a 384 MB limit, Go let the heap grow to about 300 MB before it collected.
  - The image has no shell and no `wget`, so it has no healthcheck. Prometheus reports it up or down.
- `alloy/config.alloy`: Grafana Alloy reads every container of this Compose project through the Docker socket.
  - It filters on `COMPOSE_PROJECT`, so it does not ship a dev stack on the same host a second time.
  - It looks for new containers every 5 seconds, and reads each one from its first line. So it keeps a container that lives about 10 seconds or longer complete. A shorter one-shot, such as `db-monitor-role` under `compose run --rm`, only prints to the terminal.
  - Before that limit, it counts every request line of the website's nginx by status (`nginx_requests_total`). So the count is complete in a flood, when most lines do not reach Loki. The "Error rate" alert reads it.
  - It pushes the logs to Loki with `service` and `container` labels. It sends at most 10 lines a second for each service, beyond a burst of 2,000 (`stage.limit` by `service`).
  - Loki deletes logs older than 7 days (`retention_period`). Its compactor writes marker files to `/tmp`, so the read-only container mounts a `tmpfs` there. Without it, every retention run fails with "read-only file system" and the logs are never deleted.
  - Loki has no retention by size, so this log line limit caps its disk. A continuous flood on three services stores about 130 MB a day, which is under 1 GB over the 7 days, at the measured compression of 6.6 times.
  - It counts dropped lines for each service (`loki_process_dropped_lines_by_label_total`, on the Health dashboard). The metrics still count every request.
  - It also runs cAdvisor (CPU and memory only, against the limits of each container) and the node exporter (host CPU, memory, and disk). Prometheus scrapes them from `alloy:12345/api/v0/component/...`.
  - cAdvisor reads each container through the containerd socket (`/run/containerd/containerd.sock`). The server's Docker keeps its images in containerd, and without that socket cAdvisor sees only the host's root cgroup, with no container names (#321). On a host without the socket, Docker mounts an empty directory there, and cAdvisor reads the containers through Docker as before.
  - Its `mem_limit` is 512 MB. The Alloy binary is 572 MB, and about 140 MB of its code is in memory beside an 80 MB heap, so 256 MB set off the container memory alert (#336).
  - The node exporter also reads `*.prom` files from `./.metrics` in the checkout, mounted read-only. Only the accounts backup writes there (`docs/deployment/services.md`, "Accounts database backups").
- `grafana/provisioning/` holds the datasources and one dashboard provider.
  - The datasources are Prometheus (uid `prometheus`), Loki (uid `loki`), and Tempo (uid `tempo`). The plugins in the pinned Grafana image serve them.
  - In a log line, a `trace_id` links to its trace in Tempo, and a `request_id` links to every log line with that id. A trace links back to its log lines. Grafana expands `${...}` in these files as environment variables, so the link templates escape it as `$${...}`.
  - `GF_PLUGINS_PREINSTALL_DISABLED` stops Grafana from installing plugins from grafana.com after it starts. Those installs registered these two plugins again, and their queries failed with 404 for some seconds (#198).
  - `GF_LOG_FILTERS` raises the `plugin.prometheus` logger to warn. At info, it writes one line for every query of the alert scheduler: about 52,000 lines a day, and 10% of Loki's disk (#326). Failed queries still log.
  - The dashboard provider loads `grafana/dashboards/` into the `Qafiyah` folder on every start.
  - `alerting/` holds the alert rules, the Telegram contact point, and the notification policy (see "Alerts").
- `grafana/dashboards/`: `latency.json`, `slo.json`, `statements.json`, `search.json`, `health.json` (the home dashboard), `resources.json`, `web-nginx.json`, and `logs.json`. Each one starts with a text panel that says what it measures and how to read it.

## Where the numbers come from

| Data                                                     | Recorded by                                                                                    | What it is                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `http_server_request_duration_seconds{job="api"}`        | `apps/api/src/observability/metrics.rs`, outermost layer                                       | every API request, by method, route template (`unmatched` for none), and status; a native histogram                                                                                                                                                                            |
| `http_server_request_duration_seconds{job="web"}`        | `apps/web/src/middleware.ts`                                                                   | every request that reaches Astro, timed to the end of its body (once, even when the page rewrites to `/404`), by method, route pattern, and status; an OpenTelemetry exponential histogram pushed every 15 s                                                                   |
| `mcp_tool_call_duration_seconds`                         | `apps/mcp/src/observability/metrics.rs`, once for each tool call                               | every MCP tool call, by tool and outcome (`ok`, `bad_input`, `refused`, `not_found`, `unavailable` for an API that is down or answers 5xx, `bad_response` for an API answer the server cannot read); a native histogram                                                        |
| `mcp_rate_limit_*`                                       | `apps/api/src/rate_limit/`                                                                     | the MCP-key calls the API let through (`admitted_total`), the ones it refused by the limit that refused (`refusals_total`, `limit` is `ip`, `hourly`, or `per_second`), and the hourly request limit on all MCP calls (`hourly_limit`)                                         |
| `db_client_operation_duration_seconds`                   | `apps/api/src/features/search/index/mod.rs`                                                    | every search the API runs, by index, failures included                                                                                                                                                                                                                         |
| `pg_stat_statements_*`                                   | postgres_exporter as `qafiyah_monitor`                                                         | the 100 statements with the most total time since the last reset, with their text                                                                                                                                                                                              |
| `probe_success`                                          | blackbox_exporter                                                                              | whether `/healthz` answered 2xx                                                                                                                                                                                                                                                |
| `container_*`                                            | cAdvisor in Alloy                                                                              | each container's memory (working set and RSS) and CPU, its limits, and its start time (restarts)                                                                                                                                                                               |
| `node_*`                                                 | node exporter in Alloy                                                                         | the host's CPU, memory, swap, and disk                                                                                                                                                                                                                                         |
| `qafiyah_accounts_backup_last_success_timestamp_seconds` | `scripts/accounts/backup.sh`, through the node exporter's text-file collector                  | the Unix time of the last successful accounts backup; absent until the first one                                                                                                                                                                                               |
| `{service="web"}` nginx lines                            | the website's nginx (`apps/web/nginx.conf`, `log_format json`) via Alloy into Loki             | one JSON line per request nginx answered: host, uri, status, `request_seconds`, `upstream_seconds`, `cache_status`, the `request_id` that the gateway set, and Cloudflare's `cf_ray`                                                                                           |
| `{service="api"}` lines                                  | `apps/api/src/observability/logging.rs` via Alloy into Loki                                    | `tracing` JSON; in production only `error` and `warn` lines (a 5xx, a request over 2 s, a failed query or search) and `info` "found nothing" lines, each with its request span (`span_route`, `span_request_id`, `span_trace_id`, `span_query`, and the other recorded fields) |
| traces in Tempo                                          | `apps/api/src/observability/tracing.rs` and `apps/mcp/src/observability/tracing.rs`, over OTLP | one trace for each API request: a server span named by method and route, a child span for each Postgres query and each search. An MCP tool call starts its own trace, and its API request joins it                                                                             |
| `slo:*`                                                  | `rules.yml` in Prometheus                                                                      | the request rate, the rate of bad requests, and the objective of each SLO, over 5 minutes and 1 hour                                                                                                                                                                           |

The one-shot `db-monitor-role` job (`scripts/db/monitor-role.sh`) makes sure that the Postgres role exists, on every `up`. So a new volume, the existing production volume, and a reseed all get the same result, with no manual step.

## Rules the dashboards follow

- Latency is always a percentile. It is never an average, and never an average of percentiles.
  - For the API and Astro, it comes from merged histograms: `sum by` first, then `histogram_quantile`.
  - For nginx, it comes from the raw logged `request_seconds` values (`quantile_over_time`).
- Every percentile has its request count next to it. p95 shows only with at least 100 requests in the window, and p99 only with at least 500. So at least five requests are beyond it. Otherwise, the cell is empty.
- Every latency and error view leaves out `/healthz`, because the health probe and Docker call it every few seconds.
- `pg_stat_statements` totals are costs. They are labeled "time spent", never latency.
- No data shows as "unknown", never as up. The freshness panel of the health dashboard tells a broken pipeline from no traffic, and shows whether Loki and Alloy are up.

## Traces and request ids

- The gateway sets `X-Request-ID` on every request, and removes any `traceparent` and `tracestate` that a client sent. So a client cannot choose a request id, or join many requests into one trace.
- The website's nginx logs that id with Cloudflare's `cf_ray`, and passes it to Astro and to the API proxy. Astro keeps it for the render (`keepRequestId` in `apps/web/src/lib/server/request-id.ts`, with `AsyncLocalStorage`) and sends it on every API call of that page. The API keeps it, logs it, and returns it as `x-request-id`. So a page and its API calls share one request id.
- A page response has no `x-request-id`, because Cloudflare caches HTML. To find a reader's page request, search the website's nginx log for the hex part of the `cf-ray` they saw. The colo suffix can differ.
- The MCP server records the request id on its tool span.
- The API continues a trace when a `traceparent` comes with the request, and starts one otherwise. It records the trace id on its request span, so its log lines carry it.
- The MCP server starts a trace for each tool call, and sends its `traceparent` to the API.
- The Postgres spans carry no SQL. Diesel's query text includes the bound values, which can hold search text and account data. `pg_stat_statements` already has each statement's text and its time.
- `bun run dev`, the tests, and CI leave `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` unset, so they send nothing.

## SLOs

Each SLO counts good and bad requests over a rolling 7 days. `rules.yml` records them, and the SLOs dashboard and the latency burn alerts read the recorded series. So each target is written once.

| SLO                | A request is bad when                                  | Objective |
| ------------------ | ------------------------------------------------------ | --------- |
| `api-latency`      | it takes 300 ms or more, outside `/v1/search`          | 99%       |
| `search-latency`   | a `/v1/search` request takes 1 s or more               | 99%       |
| `web-latency`      | a website request that reached Astro takes 1 s or more | 99%       |
| `api-availability` | the API answers 5xx                                    | 99.5%     |
| `web-availability` | Astro answers 5xx                                      | 99.5%     |

- `/healthz` is left out of every SLO.
- The window is 7 days, because Prometheus keeps 15. A 30-day window would need longer retention.
- The two availability SLOs have no burn alert. The "Error rate" alert already fires on 5% of 5xx over 5 minutes.

## Reading it

- **Local:** the full Docker stack serves Grafana on `http://127.0.0.1:3300` (`DEV_GRAFANA_PORT`). Sign in as `admin`, with the password `GRAFANA_ADMIN_PASSWORD` (the dev default is in `scripts/dev/compose.sh`).
  - `bun run smoke:stack` starts the stack. You can also run `./scripts/dev/compose.sh up -d --build --wait`, with the stack environment that the smoke runner sets.
  - `bun run dev` runs the API, the MCP server, and the website on the host, without `METRICS_PORT` or an OTLP endpoint. So it records nothing.
- **Production:** `bun run observe` forwards `127.0.0.1:3301` to Grafana on the VPS, over the existing SSH tunnel. It prints how to read the password from `secrets/prod.enc.env`. Explore searches the logs of every container.
- **To change a dashboard:** edit it in the UI, export the JSON, and commit it here.
  - The UI cannot save over a provisioned dashboard, so git stays the only copy.
  - Use only the variables `$route` and `$status`, and Grafana's `$__range`, `$__rate_interval`, and `$__auto`. The stack smoke check replaces exactly those when it runs every query against its own datasource.

## Alerts

Grafana alerting sends every alert to the Telegram group "Qafiyah Alerts", through the bot `@vigorousJJa_bot`. It sends a message when an alert fires, again every 4 hours while it keeps firing, and once when it resolves. Grafana evaluates the rules every 20 seconds.

| Alert                                 | Fires when                                                                                                                                                                                                                      | After  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| API down, Website down, MCP down      | the `/healthz` probe fails                                                                                                                                                                                                      | 1 min  |
| Postgres down                         | `pg_up` is 0                                                                                                                                                                                                                    | 1 min  |
| Metrics pipeline down                 | Prometheus cannot scrape Alloy, Loki, the probes, or an exporter                                                                                                                                                                | 1 min  |
| Telemetry dropped                     | Prometheus dropped a scrape over its `sample_limit`, or Loki or Tempo refused data at a limit, in the last 15 minutes. Loki's drops of old lines after a restart (`greater_than_max_sample_age`, `too_far_behind`) do not count | 1 min  |
| Error rate                            | more than 5% of requests fail over 5 minutes, with at least 20 requests. It checks the API, Astro, and the website's nginx one by one. A failure is a 5xx, and for nginx also a 499 (the visitor gave up waiting)               | 2 min  |
| Container memory                      | a container's RSS (memory the kernel cannot free, so not the page cache) is above 90% of its memory limit (#349)                                                                                                                | 2 min  |
| Disk                                  | a host filesystem is more than 85% full                                                                                                                                                                                         | 2 min  |
| API, Search, and Website latency burn | more than 14.4% of requests are slower than the target over both the last hour and the last 5 minutes, with at least 100 requests in the hour. They read the `slo:*` series                                                     | 2 min  |
| MCP hourly request limit              | MCP calls used more than 80% of the hourly MCP request limit over the last hour. The summary gives the response: block the top IP addresses with a Cloudflare custom rule                                                       | 10 min |
| MCP refusals                          | the shared MCP limits (hourly or per second) refuse any call over 15 minutes; one address's own limit does not count                                                                                                            | 1 min  |
| Accounts backup stale                 | the last successful accounts backup is more than 26 hours old                                                                                                                                                                   | 5 min  |

- The latency targets are first guesses: 300 ms for the API outside `/v1/search`, 1 s for `/v1/search`, and 1 s for the website. Tune them in `rules.yml` after some weeks of production data. 14.4 times the budget of a 99% SLO is 0.144.
- A rule whose query returns no data stays quiet. "Metrics pipeline down" is the alert for missing data.
- **Credentials:** `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` exist only in `secrets/prod.enc.env`. The schema refuses them in dev. Without them, `docker-compose.yml` passes placeholders, so a dev or CI stack evaluates the rules but every send fails. Grafana logs Telegram's answer, never the token.
- **To silence alerts** (for planned work that stops a service): open Grafana (`bun run observe`), go to Alerting, then Silences, and add a silence on `severity =~ .+`. Grafana keeps no volume, so a deploy that recreates it also drops its silences. A reseed needs no silence, because the API keeps serving (#322).
- **If the group changes:** Telegram gives a group a new chat ID when it becomes a supergroup (for example, when topics are turned on). Alerts then stop. Read the new ID from the bot's `getUpdates`, and update `TELEGRAM_CHAT_ID` with `bun run secrets:edit prod`.

## Tests

`scripts/smoke/observability.ts` runs in the `stack` CI phase, after the other suites. It checks these things:

- Every dashboard is provisioned.
- Every Prometheus target is up.
- The API, website, and MCP histograms have observations, and the API records MCP admissions.
- The exporters report, and every health probe succeeds.
- Container and host metrics arrive.
- The website's JSON access log reaches Loki.
- Every query in every dashboard evaluates against Prometheus or Loki.
- Every alert rule is provisioned, and its query evaluates against Prometheus.
- The website's nginx log carries the request id from the gateway.
- The SLO rules record their objectives and the API traffic.
- API traces reach Tempo with their Postgres and search spans, and an MCP tool call shares one trace with its API request.

## Security and privacy

- Alloy mounts the Docker socket, the containerd socket, and the host's `/`, `/proc`, `/sys`, and `/var/lib/docker`, all read-only. It also joins the host's cgroup namespace. This is how it reads the logs and stats of every container. So an attacker who takes over Alloy would have the equivalent of root on the host. Alloy publishes no port, and is only on the `observability` network. For this reason, the apps send their traces straight to Tempo, not through Alloy.
- Tempo is on the `observability` network and on its own `traces` network, which only the API and the MCP server join. So the website, which faces the internet, cannot read traces or send false ones. Tempo publishes no port.
- Loki keeps visitor addresses, request URIs, and search text for 7 days. Tempo keeps request paths, routes, and the recorded span fields (search text among them) for 3 days. Docker's own rotation keeps them only up to 30 MB of lines for each container. Grafana is reachable only through the tunnel, behind its sign-in.

## Known limits

- The website numbers on the Latency dashboard do not include pages that nginx answers from its cache, or static files. Those never reach Astro. The Website nginx dashboard covers every request that nginx answered. Neither includes the time of the gateway or of Cloudflare.
- nginx measures time in milliseconds, so a cache hit often reads 0.
- Counts over a window are estimates, from Prometheus `increase()` and Loki `count_over_time`. `increase()` extrapolates to the edges of the window, so a short burst can read a few percent high.
- Prometheus 3.15 still marks `created-timestamp-zero-ingestion` as experimental.
- The website does not send traces. Sentry's SDK already owns its OpenTelemetry tracer, and samples 10%. So a page render and the API calls it makes are separate traces. They share the page's request id, which links them in Loki.
- A deploy also recreates Tempo when `tempo.yml` changes, and Prometheus when `rules.yml` changes.
- Grafana keeps no volume. It provisions its datasources and dashboards on every start. A recreated container (a deploy that changes Grafana's image, its Compose configuration, or a file under `grafana/`) asks for the sign-in again. A deploy also recreates Prometheus, Loki, or Alloy when its configuration file changes (#338). A plain restart, or a deploy with no change to Grafana, keeps the session.
