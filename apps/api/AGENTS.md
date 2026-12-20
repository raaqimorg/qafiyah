# API Agent Guide

This is the read-only Rust and axum service over Postgres and an embedded Tantivy search index for the qafiyah.com Arabic poetry catalog. It is versioned under `/v1`, and is contract-first through `utoipa`. If the code no longer matches the committed `generated/openapi/openapi.json`, CI fails (`site/openapi.rs`).

## Shape

The code is in feature folders under `src/features/`. The paths below that start with a feature name (`poems/types.rs`) are in that folder. The shared code stays at the top of `src/`: `http/`, `rate_limit/`, `observability/`, `config.rs`, `database.rs`, and `state.rs`. Each feature has the same files:

- `handlers.rs`: the axum handlers, their query parameter structs, and the 404 resource of each taxonomy. Handlers stay thin.
- `service.rs`: the rules, with no I/O, and the repository trait that the feature needs.
- `repository.rs`: the Postgres implementation of that trait. In `taxonomies/`, which has no rules, `repository.rs` holds both the trait and `PgTaxonomyRepository`.
- `types.rs`: the feature's domain types and its public JSON and OpenAPI types.
- `tests.rs`: the HTTP tests of the feature (see "Tests").

The features are `poems`, `poets`, `taxonomies`, `feelings`, `word_endings`, `translations`, `search`, `short_links` (the `/go` redirects), `site` (the docs, the OpenAPI document, `robots.txt`, `llms.txt`, and `security.txt`), and `accounts`. A feature has only the files that it needs.

The database and the search index are behind traits, so the dependencies point inward. The handlers call the service. The service declares what it needs as repository traits. The `repository.rs` files and `search/index/` implement them.

- The services are pure, with no I/O.
  - The domain types use domain words (`PoemSearchParams`, `PoetListParams`, and so on), with no `serde` or `utoipa`, unless the type is also the public type (`Poem`, `PoemSummary`, `Term`). The filter and facet types are domain types too.
  - The services hold the rules: verse parsing and the assembly of a poem's detail, the visibility and order of facets, the random poem share text, and snippet selection.
  - They hold the traits `TranslationRepository` and `SearchIndex`. `PoemRepository`, `PoetRepository`, `FeelingRepository`, and `WordEndingRepository` are in the `repository.rs` of their feature, next to `PgPoemRepository`, `PgPoetRepository`, `PgFeelingRepository`, and `PgWordEndingRepository`.
  - A function that applies rules takes its repository as an argument (`poems::service::find_poem_by_slug(state.poems.as_ref(), slug)`). A plain read calls the repository directly.
  - The services know nothing about HTTP. They return their own errors: `PoemError`, and `StoreError` (`database.rs`), the failure that every repository and the search index return. `http/error.rs` maps them to problem responses.
- The public JSON and OpenAPI types (`Poem`, `PoemSummary`, `Poet`, `PoetSummary`, `TermStats`, `PoemSearchResult`, `PoetSearchResult`, and `PoetRef`) are in the `types.rs` of their feature, next to their domain types. Where a domain type and a public type have the same shape, one type is both (`Poem`, `PoemSummary`, `PoemRef`, `Poet`, `PoetSummary`, `PoemSearchResult`, `PoetSearchResult`, `PoetRef`, `Term`, `Feeling`, `FeelingVerse`, `WordEndingSummary`, `WordEndingWord`). The others are built from their domain type with `From`.
  - Their fields carry `///` descriptions. This is the one kind of doc comment that the conventions allow, because utoipa publishes them as the OpenAPI field descriptions.
  - Handlers convert at the edge. The committed `generated/openapi/openapi.json` is the check that a rename did not change the contract by accident.
  - `Taxonomy`, `Term`, and `TermStats` are in `taxonomies/types.rs`. `Term` is both the domain type and the public type, because the two have the same shape. `PoemFilters` (the filter values of a poem list or search) and `Facets` (the poem count of each filter value) are in `poems/types.rs`. `PoetRef`, `PoetCursorKey`, and `PoetListParams` are in `poets/types.rs`.
- `http/` holds what every feature shares:
  - `error.rs`: `AppError` and `ProblemDetails`, the one problem details shape that both the responses and the OpenAPI document use.
  - `response.rs`: the response wrappers (`PageResponse`, `ListResponse`, `ItemResponse`) and the redirect responses.
  - `extract.rs`: `SafeQuery<T>` and `SafePath<T>`, and the shared value types (`FourLetterSlug`, `TransliteratedSlug`, `SearchQuery`, `PoetFilter`, `TermFilter`, `NoParams`).
  - `pagination.rs`: `Cursor`, `Page`, the cursor text, and the cursor parameters (`PageCursor<K>`, `OffsetCursor<PAGE_SIZE>`, `SlugPageParams`).
  - `cors.rs`, `cache.rs`, and `client_ip.rs`.
- The request side:
  - `SafeQuery<T>` (`serde_html_form` and `serde_path_to_error`) decodes every query into one `#[derive(Deserialize, utoipa::IntoParams)]` struct for each endpoint. That struct also generates the endpoint's spec parameters.
  - Each value type pairs its check with its schema. A feature's own parameter types are in its `types.rs` (`RandomPoemOption`, `SearchSection`, `Locale`, `LocaleParams`, `PoetCursor`).
  - Lists page by cursor. `http/pagination.rs` holds `Cursor` (after or before a key) and `Page`, a page with its `next_cursor` and `previous_cursor` keys, and writes a cursor as base64url JSON. A cursor also carries the number of the page it opens (`{"after":1264,"page":3}`), and each page answers its `pageNumber`, so the website titles a page without trusting a number in its URL. The cursor ends with a 16-byte HMAC-SHA256 under `CURSOR_SECRET` of its JSON and of its list (`ListScope`: the path and the sorted query, without `cursor` and `locale`), so a client cannot change the number or carry it to another list, the same as Google's AIP-158 asks of page tokens. A cursor without a valid signature for its list (from before version 44, edited, or sent to another list or other filters) still opens its page, with `pageNumber: null`, and the website redirects such a page to the first page. serde_json's `float_roundtrip` feature is on, so the score in a poet search cursor reads back exactly; without it, poets tied on one score repeated a page forever. The search sections use an offset cursor (`{"offset"}`), because search ranks by score. `search/types.rs` holds `MAX_SEARCH_RESULT_COUNT`, `SearchResults` (what a search found, with its total count), and `PageResponse::at_offset`.
  - Unknown parameters are refused (`deny_unknown_fields`, and `NoParams` on operations that take none). The `detail` of every 400 names the parameter.
  - Derive `utoipa::IntoParams` and implement `utoipa::PartialSchema` by their full path. Do not import the traits. utoipa's macros write those paths with the span of the field, and `unused_qualifications` refuses them when the trait is imported.
- `accounts/` does the same for the separate `qafiyah_accounts` database, with one folder for each part: `users/`, `sessions/`, `api_keys/`, and `usage/`.
  - It holds key generation and hashing, session ids and their lifetime, email normalization, the key cache (`api_keys/cache.rs`), and the usage recorder.
  - It holds the traits `UserRepository`, `SessionRepository`, `ApiKeyRepository`, and `UsageRepository`.
  - `accounts/handlers.rs` holds the account router and its guard, `require_internal_api_key`. The account routes keep their request and response bodies (`UpsertUserBody`, `UserIdBody`, `SessionIdBody`, `CreateApiKeyBody`) in their `handlers.rs`, in the same way as the public types.
  - Its schema is in `apps/api/migrations/`, the only migrations in the repo. There is one directory for each migration, with an `up.sql`, and Diesel applies them at startup. A failed migration is logged and sent to Sentry, and the API starts anyway, so an accounts outage never stops the website. The corpus database has no migrations; the `data/db/` dumps manage it.
- The `repository.rs` files are the Postgres adapters. They and `database.rs` are the only code that uses Diesel.
  - `translations/repository.rs` reads the translation tables for the `locale` parameter, and `translations/service.rs` puts the translated text into the Arabic response (`docs/i18n.md`). Search never reads the translation tables.
  - `database.rs` holds the deadpool pool (`pool`, `corpus_setup`, `accounts_setup`).
  - It also holds the typed schemas. `database::corpus` is re-exported from `crates/corpus`. `database::accounts_schema` is generated by `bun run db:schema` from the dev databases, and checked with `bun run db:schema:check`.
  - It also holds the SQL functions that the queries call, `migrate` (which applies `migrations/` at startup), and `Uncached`. `Uncached` sends one query unnamed, so Postgres plans it for its values (see `docs/exceptions.md`).
  - There is one repository for each trait (`PgPoemRepository`, `PgPoetRepository`, `PgTaxonomyRepository`, `PgUserRepository`, `PgSessionRepository`, `PgApiKeyRepository`, `PgUsageRepository`, and so on).
  - Adapters return `database::StoreError`, never `AppError`. "Not found" is `None`.
  - A pool that times out or cannot reach Postgres gives `StoreError::Unavailable` (503 with `Retry-After`). So does a query that passes `statement_timeout` (SQLSTATE 57014) or loses its connection. Any other failure is `Database` (500).
  - `PgPool::get` tries again to open a refused connection for up to 2 seconds (`PG_CONNECT_RETRY_SECONDS`), before that 503. The reseed's database swap refuses new connections for about a tenth of a second, and a request waits through it (#330). deadpool alone returns the first refusal.
- `search/index/` is the search adapter. `TantivyIndex` opens the two indexes that `apps/search-indexer` builds, from `SEARCH_INDEX_DIR`, and implements `SearchIndex`. The API does not start without them.
  - `rules.rs` holds the tuning constants: the relevance tiers, the poet boosts, and the request words.
  - `query.rs` builds the queries, `poems.rs` and `poets.rs` run them, and `highlight.rs` marks the matched words (`MARK_OPEN` and `MARK_CLOSE`). `search/service.rs` picks the snippet.
  - Each search runs on a blocking thread, at most one for each CPU.
- `state.rs`: `AppState` holds every repository as `Arc<dyn Trait>`. `AppState::new` takes the Postgres pools and the search index. A test can replace any field with a fake.
- `lib.rs::app` connects each feature's handlers to the OpenAPI contract.
- A constant is in the module that uses it. A constant that several features use is in the shared module closest to its meaning (`config.rs`, `lib.rs`, or a file in `http/`).
- `observability/metrics.rs`: the outermost layer records every request into the native histogram `http_server_request_duration_seconds`, by method, status, and the matched route template (or `unmatched`).
  - `search::index::TantivyIndex` records every search into `db_client_operation_duration_seconds`, by index.
  - `Metrics` is in `AppState`, so each test reads its own.
  - When `METRICS_PORT` is set, `main.rs` serves `observability::metrics::router` on that port, in the Prometheus protobuf format. Only compose sets it, to 9464, which is not published. The public router never serves `/metrics`.
  - What reads the metrics is in `apps/observability/AGENTS.md`.
- `observability/logging.rs` is the logging, through `tracing`.
  - `subscriber` builds the one JSON subscriber. `main.rs` writes it to stdout, and the tests to a buffer.
  - `trace` is `tower-http`'s `TraceLayer`, with a `request` span for each request. The span has the method, the route, the path, the request id, and every field that a handler records with `tracing::Span::current().record`. All fields are declared at the start, because tracing drops an undeclared field without a message.
  - A closing `request` event gets its level from the production rule: `error` for 5xx, `warn` over 2 seconds, and `debug` for the rest.
  - `record_result_count` records a result count, and logs `info` "found nothing" at zero.
  - `tower-http`'s request-id layers set and return `x-request-id`. They keep an id that comes with the request, which the gateway sets.
  - `subscriber` has two layers, each with its own filter. The JSON lines use the log directives. The trace layer (`observability/tracing.rs`) takes `qafiyah_api` spans and the `otel` target. So the Postgres and search spans go to traces, never into a log line.
- `observability/tracing.rs` sends traces over OTLP when `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set. Only compose sets it. If the endpoint is not a valid URL, the API logs a warning and sends no traces.
  - The request span continues an incoming `traceparent`, records its `trace_id`, and is marked failed on a 5xx.
  - `database.rs` sets a diesel `Instrumentation` on each connection, with a span for each query. The span holds no SQL, because diesel's query text includes the bound values.
  - `PgPool::get` gives each connection a new `Instrumentation` when it leaves the pool. A request that is cancelled mid-query (a client that hangs up, or a failed `try_join!`) gets no end event for that query. With the old spans kept, every later query span on that connection would end one query late.
  - The pool checks a reused connection with `SELECT 1` before it hands it out (`RecyclingMethod::CustomFunction`, the same query as diesel-async's default `Verified`), inside a `pool check` span. So a handler's trace shows one more `query` span for each connection that it takes from the pool: about one extra Postgres round trip (about 0.5 ms) for each statement. This is deliberate. `RecyclingMethod::Fast` would drop the round trip, but then the first request on a connection that a Postgres restart or a reseed broke would fail. The round-trip budgets in `scripts/smoke/trips.ts` subtract the `pool check` spans, so they count real queries only.
  - `search::index::TantivyIndex` puts each search in a span.
  - The batch exporter sends from its own thread, off the request path. When Tempo is down, it drops spans, and requests go on.
- `accounts/api_keys/static_api_keys.rs` and `rate_limit/` decide the request limits of each client. `rate_limit/buckets.rs` picks the buckets of a client, `rate_limit/limiter.rs` counts them, and `rate_limit/layer.rs` is the middleware. `STATIC_API_KEY_INTERNAL` and `STATIC_API_KEY_FULL` skip them. `STATIC_API_KEY_MCP`, the key of the MCP server (`apps/mcp`), does not: its calls count against the client IP address that the MCP server forwards (`MCP_HOURLY_IP_REQUEST_LIMIT`, 600 an hour), and against an hourly and a per-second total of all MCP calls (`MCP_HOURLY_REQUEST_LIMIT` and `MCP_PER_SECOND_REQUEST_LIMIT`). Every other key comes from the accounts database. `docs/deployment/environments.md` ("Rate limiting and API keys") has the numbers, and `docs/exceptions.md` has the reasons.
- The layers:
  - `cors`, the request-id and trace layers, and `error` wrap every route. `rate_limit` wraps the whole `/v1` nest, its 405 fallback, and its own 404 fallback, so an unknown `/v1` path is counted too.
  - Inside `error`, a 6-second deadline (`REQUEST_DEADLINE_SECONDS`, tower's `TimeoutLayer` behind axum's `HandleErrorLayer`) answers 503 to a request that runs longer. This is above the 5-second query and search timeouts, and below the website's 8-second proxy timeout and 10-second render timeout.
  - `cache` also wraps the routes of the OpenAPI router, and only those.
  - `poems::handlers::random` and the `/go` redirect routes are merged outside the cache layer on purpose (see `lib.rs::app`). The random poem is still in the OpenAPI document, listed in the `paths` of `ApiDoc`.
- `generated/`: nothing here is written by hand (see "Generated files" in `docs/code-conventions.md`).
  - `openapi/openapi.json` is the output of `build_openapi_document()`. The drift test in `site/openapi.rs` checks against it. To generate it again, run `bun run openapi:generate`.
  - Only `#[cfg(test)]` code includes this file, with `include_str!` at compile time. So if it moves or is missing, only `cargo test` is affected, never a release build.
  - `diesel/accounts.gen.rs` is the accounts Diesel schema that `database.rs` compiles in. The corpus schema is in `crates/corpus`. After a dump that changes the corpus schema, or after a new accounts migration, generate both again with `bun run db:schema`.
- `vendor/scalar/`: the Scalar script of the docs page at `/v1/docs`, copied unchanged from `dist/browser/standalone.js` of the npm package `@scalar/api-reference`. The API embeds it and serves it at `/v1/docs/scalar-api-reference-<version>.js`, cached for a year.
  - A test in `site/spec.rs` pins its sha256. To upgrade, replace the file, put the new version in its name and in `SCALAR_SCRIPT_PATH`, and update the sha256 in the test.

## Deliberate, non-obvious behavior

Before you assume that something is accidental, read the API section of `docs/exceptions.md`.

## Tests

There are three tiers, cheapest first.

**Inline tests.** Unit tests and seeded property tests are next to the code that they cover.

**HTTP tests** drive the assembled `app()` in the process, with `tower::ServiceExt::oneshot`. Each feature keeps its own in `<feature>/tests.rs`. The tests of what every route shares (routing, CORS, caching, errors, and parsing) are in `http/tests/`, and the tests of logs, metrics, and traces are in `observability/tests/`. They use `test_support.rs` for these things:

- lazy database pools that fail on first use. `poems/tests.rs` uses in-memory repository fakes instead, which test a handler's behavior without a database.
- `FakeSearchIndex`, a search index fake that records every search it is asked and answers nothing, one poem and one poet, or a failure
- request helpers, and a deterministic `Rng`

So a 503 from one of those routes proves that the request tried to use the database, and a 400 proves that it did not.

**`tests/db.rs`** runs every contract operation and the accounts flows against the dump that is loaded.

- It returns early unless all three `QAFIYAH_TEST_*` variables are set (the two databases and `QAFIYAH_TEST_SEARCH_INDEX_DIR`). So plain `cargo test` needs no infrastructure. `bun run rust:test:db` sets them from the dev stack.
- Most search guards in `tests/db/search.rs` need no database. Each builds a throwaway Tantivy index in a temporary directory, with prepared poems or poets, so plain `cargo test` runs them.
- Every search rule is tested there by what a search returns: recall, ranking and its tie-breaks, the classical-era and typed-hamza boosts, variants, browse order, facets, and poet order.
- Each accounts test runs inside `Harness::isolated`, which deletes its user even when the test panics.

Request examples are only in the `example` of each parameter, never in description text. `bun run api:conformance`, which the dev smoke run calls, sends them through Schemathesis. It fails unless every operation answers 2xx. So an example must exist in the 100-poem sample, and in the full dump. The same run then calls `bun run api:fuzz`, which sends generated input to every operation. So each parameter's schema must state the bounds that its parser checks (for example, the `minimum` and `maximum` of a page).

Before a pull request that changes the API, run three checks that CI leaves out because they are slow or need judgment (`scripts/AGENTS.md`, "api/"):

- `bun run api:fuzz --max-examples=1000`: the deep fuzz pass.
- `bun run api:breaking`: the breaking changes in the OpenAPI document since `origin/main`.
- `bun run api:mutants`: the edits to the changed code that no test catches.

Tests check what a caller sees (responses, rows, pages), not how the code produces it. There is one exception: the two SQL-shape tests in `poems/repository.rs`. They require `= $n` for one id and `= ANY` for several, because that shape is the planner requirement in `docs/exceptions.md`.

## Everything else

Key comparison, CORS, error shapes (RFC 9457 problem+json), caching (ETag and Cache-Control), and OpenAPI generation beyond the contract-drift check are ordinary axum and utoipa plumbing. Each has one file, and nothing in them is unexpected.
