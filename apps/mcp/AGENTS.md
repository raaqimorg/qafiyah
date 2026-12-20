# MCP Agent Guide

This is the read-only MCP server for qafiyah.com, in Rust with axum and the official MCP SDK (`rmcp`). It serves nine tools over stateless Streamable HTTP at `https://mcp.qafiyah.com/mcp`. Each tool makes one call to the public API on the internal network. The app holds no data and no state.

## Shape

- `config.rs`: one `Config`, read from the environment (see "Settings").
- `client_ip.rs`: `forwarded_client_ip` reads `CF-Connecting-IP` only when the request's peer is in `TRUSTED_PROXIES`. From any other peer, the app sends the API no client IP address.
- `api.rs`: `ApiClient`, the one module that calls the API. It owns the URL building and the headers; each tool file owns its API path and query names.
  - It sends `STATIC_API_KEY_MCP` as `x-api-key`, the client IP address as `CF-Connecting-IP`, the request id that nginx gave the call as `x-request-id`, and no other header. So an MCP call and its API call share one request id in the logs.
  - It builds each URL from percent-encoded path segments, and follows no redirects.
  - It turns each answer into an `ApiReply` (a 200 body, or the `Location` of a 301 from a former slug) or an `ApiFailure` (429, 400, 404, `Unavailable` for no answer or a 5xx, and `BadResponse` for a 301 without `Location` or any other status). A 200 body that the tool cannot parse also counts as a bad response. A URL too long to send (over 64 KB, such as a query of 11,000 letters) is a `BadRequest`, like a 400.
- `tools/`: the MCP server.
  - `mod.rs`: `McpServer`, the MCP server, its instructions, and `call_api`, the call path that every tool shares. Its nine tools are `search`, `list_poems`, `get_poem`, `get_random_poem`, `list_poets`, `get_poet`, `list_terms`, `list_feelings`, and `list_feeling_verses`. Each one is marked read-only, and its input schema follows the API's parameters. Every tool but `get_random_poem` takes an optional `locale` (`LOCALE_PATTERN`), which it passes to the API for translated names.
  - `search.rs`, `poems.rs`, `poets.rs`, `taxonomies.rs`, `feelings.rs`: one file for each API feature, with its input types, its tools (one `#[tool_router]` block, merged in `mod.rs`), and the shaping of its results.
  - `poems.rs`: `cap_poem` keeps whole verses, from the first, up to `MAX_POEM_CHARACTER_COUNT` characters, and adds `shownVerseCount` and a note with the url of the full poem. So one result stays under the assistants' output limits.
  - `results.rs`: every poem and poet in a result gets a `url` next to its `slug` (`SiteUrl::page` gives `{site}/poems/{slug}` or `{site}/poets/{slug}`). The site is `https://qafiyah.com` when `ENVIRONMENT=production`, and the dev website `http://localhost:4321` otherwise (`config.rs`). A former slug answers `isFormerSlug: true` with the kept slug and its url. It also holds the text of each tool error.
  - `slugs.rs`: the API's slug patterns. Poem and poet slugs are four ASCII letters. Term and feeling slugs are transliterated: lowercase letters and hyphens, starting with a letter. A tool checks its path slug before the call, because a slug like `../../account/sessions` would change the route.
- `observability/metrics.rs`: the native histogram `mcp_tool_call_duration_seconds`, by `tool` and `outcome`. Both labels come from fixed sets (the nine tool names, and `ok`, `bad_input`, `refused`, `not_found`, `unavailable`, `bad_response`). So an alert can tell an API outage from a contract bug.
- `observability/logging.rs`: `tracing` JSON lines. In production, only `warn` and `error`, and only `error` from rmcp. rmcp writes a `warn` for each request that it refuses (an `Origin`, a `Host`, an unknown tool), so any client could write one line for each request. The app writes a `warn` line only when the API fails; a refusal, a bad slug, or a 404 is a metric, never a log line.
- `observability/tracing.rs`: when `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set (only compose sets it), each tool call is a span, and `api.rs` sends its `traceparent` to the API. So a tool call and its API request are one trace in Tempo. The spans go to Tempo only, never into a log line. If the endpoint is not a valid URL, the server logs a warning and sends no traces.
- `lib.rs`: `app` mounts the MCP service at `/mcp`, `/healthz`, and the `well_known` routes, and answers 404 for every other path. `/mcp` runs at most `MAX_CONCURRENT_MCP_REQUESTS` requests at once, so MCP never holds more than half of the API's Postgres connections. `transport_config` sets the MCP transport.
- `well_known.rs`: `/robots.txt` and `/llms.txt`, filled from `well-known/robots.mcp.txt` and `well-known/llms.mcp.md` at build time. The Dockerfile copies `well-known/` for that.

## Settings

| Variable                             | Compose                       | `bun run dev`                 | Production                 |
| ------------------------------------ | ----------------------------- | ----------------------------- | -------------------------- |
| `INTERNAL_API_URL`                   | `http://api-backend:8787`     | `http://localhost:8787`       | required                   |
| `STATIC_API_KEY_MCP`                 | from the secrets              | from the dev secrets          | required                   |
| `TRUSTED_PROXIES`                    | the `backend` subnet          | unset (no peer is trusted)    | required                   |
| `MCP_ALLOWED_HOSTS`                  | `mcp.qafiyah.com`             | unset (rmcp's loopback hosts) | required                   |
| `MCP_PORT`                           | `8788`                        | `DEV_MCP_PORT` (8788)         | defaults to `DEV_MCP_PORT` |
| `METRICS_PORT`                       | `9464`                        | unset (no metrics listener)   | optional                   |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | `http://tempo:4318/v1/traces` | unset (no traces)             | optional                   |

Under `ENVIRONMENT=production`, the app refuses to start without `STATIC_API_KEY_MCP`, `TRUSTED_PROXIES`, or `MCP_ALLOWED_HOSTS`. Each one would otherwise fail without an error: every request refused for its `Host`, every caller in one shared bucket, or every call in the API's anonymous limits.

`TRUSTED_PROXIES` is `172.27.0.0/24` in `docker-compose.yml` and `172.26.0.0/24` in `docker-compose.dev.yml`, each environment's `backend` subnet.

## Limits

- The transport is stateless (`legacy_session_mode: false`) and answers JSON (`json_response: true`). `GET` and `DELETE` on `/mcp` answer 405.
- It refuses a `Host` outside `MCP_ALLOWED_HOSTS`, and any request that carries an `Origin` (403). It sends no CORS headers.
- A request body is at most 64 KiB, here and in the website's nginx.
- The time limits nest: the API answers 503 after 6 seconds, each API call stops after 8 seconds, the whole request after 9 seconds, and the website's nginx waits 10 seconds.
- The API counts MCP calls in their own buckets, by the forwarded client IP address (`MCP_HOURLY_IP_REQUEST_LIMIT`, 600 an hour), and against an hourly and a per-second total (`docs/exceptions.md`, "Internal keys bypass rate limiting and the accounts database"). The website's nginx adds a request rate and a connection limit for each IP address.

## Tests

- Inline tests cover each module. `test_support::FakeApi` is a local axum server that records each request and answers a canned response.
- The tests in `lib.rs` drive the assembled app over HTTP: `initialize`, `tools/list`, a client on an older protocol version with no session, the `Host` and `Origin` checks, 405, 413, and the deadline.
- `no_input_schema_uses_a_type_array` keeps every input schema in single types, which clients with a single-type schema dialect need.
- `every_input_property_and_value_is_camel_case` fails when a tool input has a property name or an enum value with `_`. Every input struct sets `#[serde(rename_all = "camelCase")]`. Tool names stay `snake_case`.
- The `mcp` smoke suite (`scripts/smoke/suites/mcp.ts`) runs on the dev, stack, and prod surfaces.
- To check with the official MCP Inspector, run `npx @modelcontextprotocol/inspector --cli http://localhost:8788/mcp --transport http --method tools/list --strict`.
