# Per-Service Deployment Reference

## API (`apps/api`)

The API is Rust and axum (`apps/api/Dockerfile`). It is a static musl binary in an alpine image of about 15 MB. It runs as a **non-root** user (`api`), with `tini` as PID 1.

- Its environment is the `api` service block in `docker-compose.yml`. `apps/api/src/config.rs` reads it, and refuses to start in production without the three `STATIC_API_KEY_*` values.
- The healthcheck calls `GET /healthz`. This is a 200 that never touches the database and is outside the `/v1` rate limiter, so the probe never limits itself.
- The `web` service reaches the API over the dedicated `backend` network, as `api-backend:8787`. This network is also the only source that the API trusts for `CF-Connecting-IP`.

**Logs.** The API logs JSON through `tracing`, one line for each event. Each line carries its request span: the method, the route, the path, `x-request-id`, and the fields that the handler recorded.

- A request ends with a `request` line. Its level is `error` for a 5xx, `warn` for a request over two seconds, and `debug` for the rest. A search or a list that found nothing adds an `info` line.
- With `ENVIRONMENT=production`, the filter is `warn,qafiyah_api=info`. So production keeps every error, slow request, failure, and empty result, and nothing else. In other environments, the filter is `warn,qafiyah_api=debug`. `RUST_LOG` overrides either one.
- `/healthz`, `/v1/openapi.json`, and `/v1/docs` are never logged.
- Every response carries `x-request-id`: the caller's value, or a new UUID.
- Docker's log files and Loki (`apps/observability`) keep the lines.

**Errors.** The API reports server errors to Sentry, with tags for the contract code, the method, and the path. A panic hook is installed, so a handler that dies before the error path is also reported.

- It reports only 5xx. A 404 for a slug that does not exist means that the API works, and reports of those would hide the important ones.
- Reporting needs `SENTRY_DSN` **and** `ENVIRONMENT=production`. So a developer who holds production credentials cannot fill the project from a laptop.

The metrics in `apps/observability` hold the latency and the request count of every request, for each route, with percentiles. The log line adds the details of a slow or failed request.

**Checking a deploy.** `bun run api:conformance` (or `api:conformance prod`) runs Schemathesis in Docker against a running API. It sends every documented operation its documented examples. Each one must answer 2xx, with a status, content type, headers, and body that match the committed OpenAPI document. This is the check after a deploy in `.claude/skills/deploy/SKILL.md`.

## MCP server (`apps/mcp`)

The MCP server is Rust, axum, and rmcp (`apps/mcp/Dockerfile`), in an alpine image. It runs as a **non-root** user (`mcp`), with `tini` as PID 1, on a read-only root file system.

- Its environment is the `mcp` service block in `docker-compose.yml`. It refuses to start in production without `STATIC_API_KEY_MCP`, `TRUSTED_PROXIES`, or `MCP_ALLOWED_HOSTS`.
- The website's nginx serves `mcp.qafiyah.com`, and passes `/mcp`, `/robots.txt`, and `/llms.txt` to `mcp-backend:8788` on the `backend` network. It limits each address to 600 requests a minute, and a request body to 64 KB.
- The MCP server calls the API at `api-backend:8787`, with `STATIC_API_KEY_MCP`. Its calls have their own limits (`docs/deployment/environments.md`, "Static API keys").
- The healthcheck calls `GET /healthz`. Prometheus reads its metrics on port 9464, on the `metrics` network.

`apps/mcp/AGENTS.md` covers the tools, the settings, and the time limits.

## Postgres connections

Postgres allows 100 connections, and keeps 3 of them for superusers. Every client sets its own limit:

- The API holds at most 20 connections to the corpus and 5 to `qafiyah_accounts` (`PG_POOL_MAX_CONNECTIONS`, `PG_ACCOUNTS_POOL_MAX_CONNECTIONS`).
  - The pool opens connections when it needs them, and uses them again.
  - It runs `SELECT 1` before it gives out a connection, and replaces the connection if that fails.
  - A request waits at most 2 seconds for a free connection. After that, it gets 503 with `Retry-After: 2`.
  - A whole request gets 6 seconds (`REQUEST_DEADLINE_SECONDS`). After that, it gets the same 503.
  - Each connection sets `statement_timeout = 5s` when it opens. The accounts connections also set `lock_timeout = 2s`. A query that passes the timeout gets the same 503.
- The search indexer holds 1 connection while it reindexes. `pg_dump` (for backups and dump scripts) holds 1 while it runs.

The worst case is about 30 connections. So no external pooler is necessary while one API process is the only long-lived client. When a client process stops, its sockets close, and Postgres ends its sessions at once.

For what a client leaves behind, the `db` command in `docker-compose.yml` sets these values:

- `idle_in_transaction_session_timeout=30s`: Postgres ends a transaction that stays open between statements after 30 seconds, so it does not keep its locks. An example is a forgotten transaction in TablePlus. The app's transactions last milliseconds. `pg_dump` and restores turn the setting off for their own sessions.
- `tcp_keepalives_idle=60`, `tcp_keepalives_interval=10`, `tcp_keepalives_count=3`: Postgres finds a client that disappeared without closing its socket within 90 seconds, not after the kernel's 2 hours.
- `client_connection_check_interval=10s`: Postgres cancels a running query within 10 seconds after its client disconnects.
- `max_parallel_workers_per_gather=0`: no parallel query plans. The container has one CPU (`cpus: 1.0`), so a leader and its workers would share it. A parallel hash aggregate over `poem_verses` ran for minutes, and the same query alone takes less than 2 seconds (#205).
- `log_min_duration_statement=500ms`: Postgres logs each statement that runs longer than 500 milliseconds, with its duration. Alloy sends the line to Loki with the other container logs. Request queries take a few milliseconds, so a line from the API points to a slow request. The search indexer, restores, and data checks also write lines while they run.

`idle_session_timeout` stays off, because it would close the API's pooled connections in quiet periods. To see who holds connections, run this against production:

```sql
SELECT usename, state, count(*)
FROM pg_stat_activity
WHERE backend_type = 'client backend'
GROUP BY usename, state
ORDER BY count(*) DESC;
```

## Web (`apps/web`)

The website is Astro with server-side rendering. Every route renders when it is requested, by calling the internal `api` container over the contract. It uses `INTERNAL_API_URL=http://api-backend:8787`, through `openapi-fetch` with the generated schema types. A bundled nginx caches the rendered HTML, and serves the built static assets.

- `PUBLIC_API_URL` is not set, so the developers page links to `https://api.qafiyah.com`. The browser islands call `/api/v1` on the site's own origin.
- The build runs only `astro build`. It needs no `DATABASE_URL`.
- The serve image is **fully non-root**: nginx and the Bun server both run as `nginx`, under `tini`.
- nginx listens on `8080`, and the container has no host port. Only `gateway` binds `127.0.0.1:80`, and it proxies to `web-gateway:8080`.
- The entrypoint runs both processes, and stops if either one dies. So `restart: unless-stopped` recovers a crash.
- The entrypoint starts nginx only after the Bun server accepts connections. Docker DNS lists a new replica as soon as it starts, so an nginx that listened first answered 502 for its first requests (#331). Until nginx listens, the gateway gets a refused connection and tries the other replica.
- `BUN_CONFIG_DNS_TIME_TO_LIVE_SECONDS` is `5`, the same as the nginx resolvers. Bun keeps an answer for 30 seconds by default, and kept sending requests to a removed API replica after a rollout (#327). With no cache at all (`0`), a new web replica stalled under load.
- To build only this image, run `./scripts/dev/compose.sh build web`.

Browser and server errors go to Sentry, and page views and events go to Google Analytics, only from builds that carry a release. The Images workflow builds the web image with `SENTRY_RELEASE` set to the short commit SHA, and uploads its source maps with the `SENTRY_AUTH_TOKEN` secret of the `production` environment. The Dockerfile gives it to Astro as `PUBLIC_SENTRY_RELEASE`, which turns reporting on. Dev servers and local Docker builds have no release, so they never report to the production projects.

Sentry has one uptime monitor, which is all that the plan includes. It requests `https://qafiyah.com/api/v1/poems/random?option=slug` every minute from several regions.

- The response is `no-store`. So every check goes through Cloudflare, the tunnel, the gateway, the website's nginx and its API proxy, the API, and Postgres.
- The proxy answers 502 when the API is down.
- Three failures in a row open an uptime issue in the `javascript-astro` project.
- The home page is the wrong target, because Cloudflare and nginx keep serving it from cache while the origin is down.

### Caching and freshness

Each route sets `Cache-Control` from `apps/web/src/lib/server/cache.ts`:

- HTML: one day at nginx (`s-maxage`), but only one minute in the browser. A deploy clears the nginx cache, but it cannot clear a browser's cache.
- Sitemaps: one day at nginx and Cloudflare, five minutes in the browser. Only a deploy or a reseed changes them, and both clear the caches.
- Well-known files: one day.
- 404 pages and pages for signed-in users: `no-store`.
- Permanent redirects (301): the HTML time, from the `cachePermanentRedirects` middleware, unless the route sets its own. So a canonical redirect does not reach the origin each time.
- A canonical redirect answers before any API call, except on a poet page. That page looks the slug up first, so a former slug goes straight to the kept poet in one redirect.

The layers add up: a page can sit a day at nginx, then Cloudflare can fetch that copy and keep it another day. This never shows old data in practice, because pages change only at a deploy or a reseed, and both clear nginx and purge Cloudflare.

Astro itself keeps two things in memory: the search filter lists of each language for five minutes (`search-filter-options.ts`), and the start cursor of each poem sitemap shard until it restarts (`sitemap/slug-pages.ts`). So shard N costs one API call instead of N once the shards before it were seen.

nginx (`proxy_cache`) follows these values. It stores a page only on its second request (`proxy_cache_min_uses 2`). Crawlers fetch most pages once, so without this they would fill the 1 GB cache with pages nobody asks for again. It combines concurrent misses into one request (`proxy_cache_lock`). It serves a stale copy on upstream errors and during a background refresh. New or edited poems appear within the cache time, with no rebuild.

nginx also does these things:

- It sends every URL to its canonical form on the https apex: trailing slashes are removed, and www goes to the apex if a request gets past Cloudflare's redirect rule.
- It sets the baseline security headers.
- It compresses text with gzip.
- It serves `/_astro/` as immutable.
- It serves the fixed-name files of `public/` (the favicon, the app icons, and the copies of the brand images) for one day, without `immutable`. So a changed file reaches every browser within a day. The `.json` and `.txt` files (`manifest.json` and `ads.txt`) get five minutes instead. The pages link the content-named copies under `/_astro/` instead. The API's `/favicon.ico` uses the same one day.
- It answers 404 itself for Astro's built-in endpoints that the site does not use: the image endpoint `/_image` and the server islands under `/_server-islands/`. The image endpoint would otherwise answer under a cache key without its query string.
- It answers `OPTIONS` with 204 and refuses other methods but `GET` and `HEAD` with 405 on `/poems/random` and its translated twins, as it does on the pages.
- It keeps the `/_astro/` files of every build from the last 7 days in the `qafiyah-web-assets` volume. When the current build does not have a file, nginx serves it from there. When no build has it, nginx answers a bare 404 itself, so a missing file never costs an Astro render. So a page that a browser kept from before a deploy still loads its scripts (#324). `apps/web/docker-entrypoint.sh` copies each build in when the container starts, and deletes the files that no build has used for 7 days.

**The nginx cache key** keeps the query string only where the page reads one:

- the API proxy under `/api/`
- the taxonomy term pages (`/collections`, `/eras`, `/meters`, `/rhymes`, and `/themes`, which read `cursor`)
- the feeling pages (`/feelings/{slug}`, which read `cursor`)
- the word ending pages (`/words/{slug}`, which read `cursor`)
- `/poets` (`cursor`, `era`, `q`)
- `/poets/{slug}` (`cursor`, `meter`, `rhyme`, `theme`)
- `/words`, which reads none but answers a stray query string with a 301 to the bare page. Under a path-only key, two such requests would store that 301 as the bare page itself, a redirect loop.

The home page (`/` and `/{locale}`) keeps the whole query string in the key, because the server draws the search of a shared search link. It answers a parameter that is not a search parameter (`utm_source`, `fbclid`) with a 301 to the URL without it, so a stray query string never adds an entry. nginx reads `$arg_q` without case and without decoding the name, while the page reads `q` exactly, so a key built from single parameters let `/?Q=a&q=b` be stored as the page for `?q=a`. Every other page uses only its path as the key. So a stray query string (`utm_source`, `fbclid`) gets the one cached entry, and never forces a render.

The pages that read a query string accept only one spelling of it. They answer every other spelling with a 301 to their canonical URL, before they call the API. Examples are an unknown parameter (the old `page` among them), a repeated `cursor`, or filters out of order or repeated. A cursor that leads back to the first page also gets a 301, to the bare URL. `poetUrl` writes poet filters sorted and without repeats. So each page has one URL. A later page has two cursors, one from the next link and one from the previous link. Its canonical link and its hreflang links use the API's `cursor`, which is always the next link's cursor.

A poet name search on `/poets?q=` is the one input with an unlimited number of values. So while `q` is present, nginx limits it for each visitor: 60 a minute with a burst of 30, then the 429 page. The stack smoke run checks all three behaviors (`scripts/smoke/probes/page-cache.ts` and the caching suite).

**Cloudflare caches pages too**, through two Cache Rules in the dashboard.

The first rule applies to every path on the host `qafiyah.com`:

- It makes responses eligible for cache, and takes the Edge TTL and the Browser TTL from the origin's `Cache-Control`. When there is no `Cache-Control`, it does not cache.
- So the origin decides. `no-store` and `private` responses are never stored there: `/account`, `/login`, `/auth/`, `/api/me`, a poet page whose filter list failed to load, the random poem, 404 pages, and a refused search.
- Under `/api/`, only a successful search is `public` (`max-age=300`). So a data center serves a repeated search as fresh for five minutes.
- The cache key keeps the whole query string. Poem pages read none, so a URL Rewrite Transform Rule, "Drop the query string on poem pages, which read none", removes it on `/poems/*` and `/en/poems/*` before the cache. So `fbclid` and `utm_` links share the one cached page, and the browser keeps its URL for analytics. A stray query string on another page misses Cloudflare once.

The second rule applies to `cdn.qafiyah.com`, because R2 sends no `Cache-Control` for avatars:

- It keeps an avatar at the edge for 30 days, and tells the browser to keep it for 1 day.
- The browser time is short because a purge cannot reach a browser. A replaced avatar shows within a day.
- It keeps a 404 at the edge for only 5 minutes, so an avatar uploaded after someone asked for it shows within 5 minutes, not after 30 days. The browser keeps that 404 for a day. The site links an avatar only when the API says `hasAvatar`, so only a file uploaded after its flag is set can meet this.

Pages that Cloudflare cached before a deploy show the previous build, with its inline styles and its scripts. So `bun run deploy` and `bun run db:reseed` purge the whole Cloudflare cache after the new containers pass their checks (`scripts/lib/purge-cloudflare.sh`). Both also replace `web`, whose new container starts with an empty nginx page cache. So no page keeps the data of the previous dump. It uses `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_CACHE_PURGE_TOKEN` from the production secrets. That token can only purge the cache of the `qafiyah.com` zone, which includes the avatars on `cdn.qafiyah.com`. If the purge fails, the command exits with an error and shows Cloudflare's response. Then purge everything in the dashboard by hand, before you do anything else.

**The zone's Managed Transforms** (dashboard, Rules > Settings) are set for this origin:

- **Remove visitor IP headers** is off, so `CF-Connecting-IP` reaches the gateway (see the real IP item in "nginx and TLS" below).
- **Add security headers** is off. It replaced the origin's `X-Frame-Options: DENY` and `Referrer-Policy: strict-origin-when-cross-origin` with weaker values. It also added the deprecated `X-XSS-Protection` and `Expect-CT`.
- **Add TLS client auth headers** is off, because nothing uses mTLS.
- **Remove "X-Powered-By" headers** is on.

**Other zone settings** in the dashboard:

- The SSL/TLS mode is **Full (strict)**. Every proxied host reaches the server through the Tunnel, or R2 for `cdn.qafiyah.com`, so the mode only matters if a plain proxied record is ever added. Then it refuses an origin without a valid certificate.
- A Single Redirect, "www to the apex in one step", answers `www.qafiyah.com` with a 301 to `https://qafiyah.com` and the same path and query, at the edge. The nginx `www` server block stays as a fallback.
- CAA records allow only the certificate authorities that Cloudflare uses (it adds its own list next to `pki.goog`, `letsencrypt.org`, and `ssl.com`).
- **Add visitor location headers** is on. `/api/consent` reads `CF-IPCountry` to choose who sees the consent banner, so keep it on.

### Sitemap

`/sitemap-index.xml` is generated when it is requested, and cached like any route. It lists these things:

- the poems, in shards of `POEM_SLUGS_PER_PAGE` (from `config.ts`)
- the poets. A poet with no poems keeps their page, but the sitemap leaves them out, because `GET /v1/poets/slugs` lists only poets whose `poet_stats` count is above zero.
- the collection landing pages

`pages/robots.txt.ts` (rendered from `well-known/robots.web.txt`) refers to it.

### nginx and TLS

The full configuration is `apps/web/nginx.conf`. The image has it at `/etc/nginx/nginx.conf`. nginx proxies HTML to the Astro server on `127.0.0.1:4321`, serves `/app/apps/web/dist/client` from disk, and passes `/healthz` to the Astro server, so the healthcheck fails when Astro hangs.

TLS ends at Cloudflare. So the configuration is plain HTTP by design, and `$scheme` is always `http`:

- The redirect from www to the apex is its own `server` block, with `https://qafiyah.com` written into it.
- Redirects on the same host (trailing slashes) stay relative (`absolute_redirect off`). So the browser keeps https, and never sees an `http://` Location or the internal port `:8080`.
- Pages take only `GET` and `HEAD`. `OPTIONS` gets 204, and any other method gets 405, both with `Allow: GET, HEAD, OPTIONS`. The rule is in the page locations only. `/account`, `/auth/`, and `/api/` have their own locations, so the form posts to `/account/api-keys` and `/auth/logout` still work.
- A path with `//`, a backslash, an encoded slash, backslash, percent sign, `?`, `#`, or control byte (`%00` to `%1f`, `%7f`), or a dot segment gets 400. An encoded `?` would share the cache key of the real query URL, and Astro drops an encoded tab or newline from a path, so both would alias a page. Astro decodes a path until it stops changing, so a path encoded twice (`/%2561ccount`) would reach `/account` past its nginx limits. nginx keys its cache and its limits on the normalized path, so it refuses any path that Astro could read differently.
- The baseline security headers are `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin`, and `Permissions-Policy`. `Cross-Origin-Resource-Policy` stops other sites from embedding our files, such as `/open-graph.png` and the logos, as plain images.
  - The gateway answers some bad requests itself, before any site's nginx sees them: 400 for a malformed request, 413, and 414 for a request line over 8 KB. These short HTML answers carry no security headers and no CORS headers, on every host, the API included.
  - They are in `apps/web/nginx-security-headers.conf`. They reach browsers unchanged only while Cloudflare's **Add security headers** Managed Transform stays off (above).
  - The file is included once, at `http` scope. `add_header_inherit merge` keeps it, and each server's CSP, in every `location`, also one that adds its own headers. Without it, nginx drops the inherited `add_header` as soon as a `location` sets one.
- The Content-Security-Policy is different for each host.
  - `apps/web/nginx-csp.conf` is for qafiyah.com and www. Its `connect-src` also lists the GitHub and Google avatar hosts (`avatars.githubusercontent.com`, `lh3.googleusercontent.com`). The account control in the navigation fetches the avatar of the signed-in user, to cache it. A new sign-in provider needs its avatar host there. It also lists `www.google.com`, where the Google tag sends Google signals data (`docs/analytics.md`).
  - `apps/web/nginx-csp-api.conf` is for api.qafiyah.com and mcp.qafiyah.com. Its `script-src` allows only the API's own scripts and the inline script of the docs page. The API serves the Scalar script itself (`apps/api/AGENTS.md`, "vendor/scalar/").
- The real visitor address comes from `X-Forwarded-For`.
  - Cloudflare adds the visitor as its last entry, after anything that the client sent. It also sends `CF-Connecting-IP` with the same address. This was verified on the wire on 2026-09-28: the two matched on every request, and Cloudflare refuses a client-sent `CF-Connecting-IP` with a 403.
  - The zone's **Remove visitor IP headers** Managed Transform is off. If it is turned on, it removes `CF-Connecting-IP`, and leaves the visitor as the only `X-Forwarded-For` entry. The rule below also handles that case.
  - The website's nginx trusts that header only from the dedicated `gateway` network (`172.28.0.0/24` in production, `172.29.0.0/24` in dev). Only the gateway is on that network.
  - It takes the rightmost address that it does not trust (`real_ip_recursive on`). So it ignores entries that a client adds on the left, and a peer on the default bridge cannot forge the address.
  - Every limit for each address uses this address: the `limit_req` of the website's nginx, and the API's anonymous, hourly IP request limit, and website visitor buckets. So after any change to the proxy chain, make sure that `docker compose logs web` shows real client addresses, not the `172.28.x` or `172.29.x` gateway.
  - nginx gives the address to Astro as `X-Real-IP`, and overwrites any value from the client. The search proxy sends it on to the API.
- The access log is one JSON line for each request (`log_format json`, `"source":"nginx"`). It has the visitor address (`client_ip`), host, method, URI, status, `response_bytes`, `request_seconds`, `upstream_seconds`, and the page cache status (`cache_status`). Alloy ships it to Loki, and the Website nginx dashboard reads the cache-hit ratio and the latency from it.

## Gateway (`apps/gateway`)

The gateway is the stock `nginxinc/nginx-unprivileged` image, pinned by tag in `docker-compose.yml`. It runs as a non-root nginx on `127.0.0.1:80`, and passes every request to `web-gateway:8080` with the original `Host`. It runs no WAF. Cloudflare's custom rules and rate limit refuse attack probes before they reach the tunnel (`docs/deployment/environments.md`).

`apps/gateway/default.conf.template` is its one configuration file. The image fills in two environment variables when it starts:

- `BACKEND=http://web-gateway:8080`: the `web` service's alias on the dedicated `gateway` network.
- `SET_REAL_IP_FROM=172.28.0.1` (dev: `172.29.0.1`): the gateway of the `gateway` network. The host's `cloudflared` reaches the container from that address, through docker-proxy on the published `127.0.0.1:80`. nginx takes the visitor address from `CF-Connecting-IP` only when the request comes from there.

The file, and the reason for each setting, are in `apps/gateway/AGENTS.md`.

The healthcheck fetches `/healthz` through the gateway with `wget`, so it fails when the gateway cannot reach the website's nginx and Astro behind it.

The gateway ran ModSecurity with the OWASP Core Rule Set until version 40, in detection mode only. Its log for one week (2026-12-11 to 2026-12-18) showed 54 requests that it would block. All of them were real Arabic searches that tripped rule 942100 (SQL injection), and none was an attack. So it was removed instead of enforced.

## Search: Tantivy and the indexer (`apps/search-indexer`, Rust)

The API serves search from a Tantivy index in the `qafiyah-search-index` volume. `apps/search-indexer` builds that index from Postgres. Elasticsearch served search until version 34.

- The API has 2 CPUs and 512 MiB. It runs one search per CPU at a time. At these limits it served about 150 searches a second in the local load test, against a production peak of 5.2 a second in a week (2026-12-12).
- The API mounts the volume read-write, because Tantivy's reader takes a lock file in the index directory. The API still runs with `read_only: true`.
- A deploy or a reseed downloads the prebuilt index for the current dump from the bucket (`data/index/README.md`). When none matches, it stops before it changes the API: run `bun run index:push <dump-folder>` from the same commit first. Production never reindexes.

The indexer is a one-shot init job, and `api` waits for it. What it does and when it reindexes are in `apps/search-indexer/AGENTS.md`. To fix differences on a populated index, run `bun run reindex:prod`. It does a full reindex, and the API sees the new documents at the commit. The bare `bun run reindex` acts on dev. `.claude/skills/deploy/SKILL.md` has the ordered command.

## Observability (`apps/observability`)

Prometheus, Loki, Alloy, Grafana, postgres_exporter, blackbox_exporter, and the one-shot `db-monitor-role` job run in the same Compose stack. `bun run deploy` updates them together with `db`. What each dashboard shows, and how to read it, is in `apps/observability/AGENTS.md`.

- **To open it:** run `bun run observe` on your laptop. It forwards `127.0.0.1:3301` to Grafana's `127.0.0.1:3000` on the VPS. Sign in as `admin` with `GRAFANA_ADMIN_PASSWORD`; the script prints the `sops` command that reads it. Grafana keeps no volume. So a deploy that recreates it (a new image or a changed configuration) asks for the sign-in again. Other deploys leave it running.
- **Alerts:** Grafana sends alerts to the Telegram group "Qafiyah Alerts". `apps/observability/AGENTS.md` ("Alerts") lists them, and says how to silence them.
- **To restart it:** run `docker compose restart prometheus loki tempo alloy grafana`. Neither the API nor the website waits for them. If Prometheus, Loki, or Tempo is down, there are only gaps in the graphs and the log views. Docker keeps writing its own rotated log files in either case.
- **Monitor credentials:**
  - `db-monitor-role` sets `PG_MONITOR_PASSWORD` on the `qafiyah_monitor` Postgres role on every `up`. `bun run db:reseed` also sets it on the new database, before it swaps that database in.
  - A change to it in `secrets/prod.enc.env` takes effect on the next deploy.
- **Disk:**
  - Prometheus keeps 15 days or 2 GB in the `qafiyah-prometheus-data` volume, whichever is smaller. A wipe loses only history. Do it only when someone asks: `docker compose rm -sf prometheus && docker volume rm qafiyah-prometheus-data`, then `docker compose up -d prometheus`.
  - Loki keeps 7 days of logs in `qafiyah-loki-data`. Alloy limits each service to 10 lines a second, beyond a burst of 2,000. Loki cuts each line at 16 KB. So a flood of requests keeps Loki under about 1 GB.
  - Alloy keeps only its read positions, in `qafiyah-alloy-data`.

### Accounts database backups

`qafiyah_accounts` is a separate database in the same Postgres container. It holds the user records and the hashed API keys. It is outside the `data/db/` pipeline on purpose, because that pipeline gives the corpus to anyone who asks for a token. So the accounts database has its own backup path:

- `scripts/accounts/backup.sh` runs every day at 03:17 UTC, from a systemd timer on the VPS.
  - It runs `pg_dump` in the `db` container, and encrypts the dump with `age` to `ACCOUNTS_BACKUP_RECIPIENT`.
  - It uploads the result with rclone (run from its image) to a private R2 bucket, under `accounts/`.
  - A failed dump uploads nothing.
  - After a successful upload, it writes the time to `.metrics/accounts-backup.prom` in the checkout. Alloy reads that file (`apps/observability/AGENTS.md`).
  - Grafana alerts the Telegram group when the last success is more than 26 hours old. The metric exists only after the first successful run, so run one backup by hand after you install the timer.
- The recipient is an age public key whose private half is never on the VPS. It is a maintainer's key, never the VPS's own sops key. So the VPS can write backups, but cannot read them.
- An R2 lifecycle rule on the bucket controls retention (it deletes `accounts/` objects after 30 days). The script does not.
- An R2 bucket lock rule keeps each `accounts/` object for 30 days, so nobody can delete or replace a recent backup.
- The bucket is **not** `qafiyah-assets`, which is public at `cdn.qafiyah.com`. The backup bucket has no public binding and no custom domain.
- The upload uses an R2 API token with object read and write on the backup bucket only. It is not the deploy token, and it cannot reach `qafiyah-assets`. This limit keeps a compromised VPS away from the public asset bucket.
- The required environment is `ACCOUNTS_BACKUP_BUCKET`, `ACCOUNTS_BACKUP_RECIPIENT`, `ACCOUNTS_BACKUP_R2_ENDPOINT` (`https://<account-id>.r2.cloudflarestorage.com`), `ACCOUNTS_BACKUP_R2_ACCESS_KEY_ID`, and `ACCOUNTS_BACKUP_R2_SECRET_ACCESS_KEY`. The host also needs `age`, which is installed with sops (see `docs/deployment/secrets.md`).

Install the timer once, as root on the VPS:

```bash
cp /opt/qafiyah/scripts/accounts/qafiyah-accounts-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now qafiyah-accounts-backup.timer
```

- To check it, run `systemctl list-timers qafiyah-accounts-backup.timer`.
- To run one backup now, run `systemctl start qafiyah-accounts-backup.service`.
- To read its output, run `journalctl -u qafiyah-accounts-backup.service`.
- A failed run shows in `systemctl --failed`.

To restore, download the backup (from the Cloudflare dashboard, or with `rclone copyto`). Then decrypt it on the machine that holds the private key, and stream it to the VPS:

```bash
age -d -i ~/.config/sops/age/keys.txt qafiyah_accounts_<stamp>.dump.age \
  | ssh qafiyah 'cd /opt/qafiyah && docker compose exec -T db pg_restore -U qafiyah_accounts -d qafiyah_accounts --clean --if-exists --no-owner'
```

What a lost volume really costs:

- `users` and `identities` come back when each person signs in again.
- A lost `sessions` table only makes people sign in again.
- `usage_hourly` is only for display.
- Only `api_keys` hurts. Even then, qafiyah.com keeps working, because the site authenticates with `STATIC_API_KEY_INTERNAL` from the environment and never reads the accounts database. Only third-party integrations stop working, until their owners make new keys.
