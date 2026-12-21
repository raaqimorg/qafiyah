# Environments and Configuration

## Prerequisites (VPS)

1. **Docker and Docker Compose 5.2.0**, with the repo at `/opt/qafiyah` (see "The server checkout" below). The server builds nothing: it pulls the app images from GHCR (`docs/deployment/architecture.md`). The packages `qafiyah-api`, `qafiyah-mcp`, `qafiyah-search-indexer`, and `qafiyah-web` of the `raaqimorg` account must be public, so the server pulls them without a token. The CI Docker jobs install the same Compose version. When you upgrade Compose on the server, change the version in `ci.yml` and here.
2. **sops, age, and the VPS age key.** See `docs/deployment/secrets.md`. Every deploy generates the root `.env` from `secrets/prod.enc.env`, and adds `IMAGE_TAG` and `SENTRY_RELEASE` from the checked-out commit. Compose loads that file automatically for `${VAR}`. Never edit it on the server.
3. **A Cloudflare Tunnel** (or an equivalent) for ingress and TLS. It reaches the gateway over loopback: both hosts go to `127.0.0.1:80`, and nginx routes by `Host`.

The API's `DATABASE_URL` uses the read-only role `qafiyah_api`, with `PG_API_PASSWORD` and `POSTGRES_DB`. Its `ACCOUNTS_DATABASE_URL` uses the role `qafiyah_accounts`, with `PG_ACCOUNTS_PASSWORD`. Local development needs no `.env`: `scripts/dev/compose.sh` sets default dev passwords (see `docs/development.md`).

## Starting the stack and seeding

```bash
bun run deploy   # from a dev machine: sets IMAGE_TAG, pulls the images, and starts the stack
```

This pulls and starts every service. Dependency conditions set the order:

1. `db` becomes healthy.
2. `search-indexer` runs to completion.
3. `api` starts after the indexer exits with 0, and becomes healthy.
4. `web` starts and becomes healthy.
5. `gateway` starts.

The observability containers follow their own conditions. `db-monitor-role` runs once after `db` is healthy, and `postgres-exporter` waits for it. `grafana` waits for a healthy `prometheus`, and `alloy` waits for `loki`.

**First boot only:** on an empty data volume, Postgres restores the newest dump from `data/db/` through `scripts/db/init.sh`. This takes a few minutes. The `start_period` of the `db` healthcheck is 300 seconds. The `db` container is then renamed to `<container>-<dump-number>` (for example, `qafiyah-db-0019`), so `docker ps` shows which dump it runs. Later starts use the same volume, so the name stays until the next real restore. To wipe and seed again locally, run `bun run db:reset`.

The dumps live in the R2 bucket `qafiyah-data`, not in git. On a new server, run `./scripts/db/use-dump.sh <dump-folder>` before the first start. Otherwise the first boot restores the 100-poem sample.

To ship a new database dump to production, follow the ordered steps (`bun run db:reseed <dump-folder>`) in `.claude/skills/deploy/SKILL.md`. A major version upgrade of `postgres` needs a volume wipe; see `docs/deployment/troubleshooting.md`.

## The server checkout

The server holds only the dump in use. `bun run db:reseed` downloads it from R2 into `data/db/`, and deletes every other dump there. Git holds no snapshots, so the checkout at `/opt/qafiyah` is a plain checkout. The site reads avatars from R2, never from `data/avatars/`.

Before each `bun run db:reseed`, run `df -h /` on the server. The reseed restores the corpus (about 2.3 GB) beside the live one, then installs or builds the new search index. The reseed refuses to start unless the disk keeps 10% free with the second corpus on it.

A server set up before version 16 has a sparse checkout that leaves out the old encrypted snapshots. Show it with `git -C /opt/qafiyah sparse-checkout list`. Remove it with `git -C /opt/qafiyah sparse-checkout disable`. This changes production, so do it only when the maintainer asks.

## Secrets

The production secrets are encrypted in `secrets/prod.enc.env`. They reach the VPS as a generated `/opt/qafiyah/.env`, with mode `600` and ignored by git. To change them, run `bun run secrets:edit prod`. Never change them on the server, and never paste values into a doc. See `docs/deployment/secrets.md`.

## Rate limiting and API keys

The API serves **the same response body to every caller**. There is no capped data, no scope, and no `Vary: x-api-key`. Only the number of requests an hour changes from caller to caller, and each response's `X-RateLimit-*` headers report it.

That is why JSON reads are `Cache-Control: private, max-age=300`. The caller's own browser can use a response again for five minutes. No shared cache (Cloudflare, nginx) can store one, because it would give one caller's counters to the next caller, and cached hits would skip the count.

The website's `/api/v1/search` proxy removes those headers, so every visitor gets the same response. The proxy sets its own `public` policy on successful searches (`max-age=300, stale-while-revalidate=86400`). The website's nginx serves a cached search as fresh for five minutes. After that it serves the stored answer and refreshes it in the background, so an entry lives until a day passes without a request for it (`inactive=24h`). A deploy clears the cache. The stack smoke run checks that a repeated search is a cache hit. Cloudflare also caches a successful search, fresh for the same five minutes, and a copy stored in one data center also serves the others (`services.md`, "Cloudflare caches pages too").

Anonymous callers share an hourly bucket for each address:

- An IPv6 caller is counted by its /64, which is the block that one subscriber usually gets. So rotating addresses inside it gives no extra allowance.
- Its /48 shares a second bucket of ten times the anonymous limit. So rotating across /64s stops there.

Website visitors never reach those buckets, because the site calls the API with `STATIC_API_KEY_INTERNAL`. A visitor's search through the site gets its own buckets instead (below). Each caller with a key gets its own bucket and its own number. A caller over the limit gets `429` as `application/problem+json`, with `Retry-After`. Every response to a counted caller carries `x-ratelimit-limit`, `x-ratelimit-remaining`, and `x-ratelimit-reset`. An unlimited static key gets none.

Every request that matches a `/v1` route counts, whatever the answer: 200, 301, 302, 304, 400, 404 for an unknown slug, 404 for an unknown `/v1` path (`/v1/` too), 405, and `HEAD`. A path outside `/v1` (`/`, `/healthz`, `/robots.txt`, `/llms.txt`), the API reference script (`/v1/docs/scalar-api-reference-*.js`, cached for a year), and a CORS preflight do not count.

### Where requests are limited

There are three layers, outermost first.

**Cloudflare** has three custom rules, one rate limiting rule, and one Request Header Transform Rule, set in the dashboard (`docs/deployment/services.md` lists its cache, rewrite, and redirect rules). The Free plan allows five custom rules and one rate limiting rule.

The transform rule, "Tell the origin whether the client is a verified bot", sets `X-Verified-Bot` to `to_string(cf.client.bot)` on every request, and so replaces any value that a client sends. The website's nginx exempts a request with `true` from every `limit_req` on `qafiyah.com` (below). If the rule is removed, search engine crawlers get the same limits as everyone else.

The custom rules block a request with Cloudflare's own `403`, so it never reaches the tunnel. In order:

1. **Scanner tools and paths:**
   - a path segment that starts with a dot, except `/.well-known/`
   - `/wp-` anywhere in the path
   - script, configuration, backup, archive, and key file extensions (`php`, `env`, `sql`, `bak`, `zip`, `pem`, and others)
   - well-known admin and product paths (`/admin`, `/phpmyadmin`, `/cgi-bin/`, `/actuator`, and others)
   - the default user agents of scanners (`sqlmap`, `nikto`, `nuclei`, `nmap`, and others)
2. **Attack payloads in the URL:** the decoded, lowercased URL contains a common injection marker (`<script`, `union select`, `/etc/passwd`, and others).
3. **Methods the site never uses:** any method but `GET`, `HEAD`, and `OPTIONS` on the four site hosts. `POST` to `/account/api-keys` and `/auth/logout` is allowed, and so is `/cdn-cgi/*`, where a Cloudflare challenge posts.

The origin runs no WAF. So these rules are the only layer that refuses such probes. They stop a tool with its default settings, not a person who changes them.

- Before you add a route under a blocked path or extension, or a new `POST` route, change the rule in the dashboard.
- Keep one custom rule free for an incident.
- `bun run smoke:prod` sends a few requests that these rules block. On prod, those probes expect Cloudflare's `403` (`expectOn: { prod: ... }` in `scripts/smoke/`). Each of those statuses was checked on prod on 2026-12-18. A payload that the rules let through, such as an attribute breakout, expects its origin status.

The rate limiting rule is a flood guard far above what a visitor sends:

- A client address that sends more than 60 counted requests in 10 seconds is blocked for 10 seconds with Cloudflare's own `429` (error 1015).
- It does not count `/_astro/*`, `/cdn-cgi/*`, or `/poets/*/avatar.webp`, which Cloudflare serves from its cache. Cloudflare's own cache hits on other paths still count, because the Free plan cannot skip them.
- On 2026-12-18, a headless browser on the dev stack clicked through 120 pages. A page cost 2 counted requests on average (the document and `/api/me`), 1 when the browser had the page cached, and 4 at most (the search page). A first visit cost 3 counted requests out of 40, and the other 37 were excluded files. A submitted search costs 2, and typing costs nothing.
- A reader sends 4 to 20 counted requests in 10 seconds, and someone who clicks as fast as possible about 40. So 60 leaves room for several readers behind one shared address, such as a mobile carrier or an office.
- An API key can trip it: the free plan's per second request limit is 100 requests in 10 seconds, and premium and enterprise allow more. The MCP server cannot, because it calls the API inside the server.
- On the Free plan, the rule can match only the path and the verified bot flag. So it cannot tell `qafiyah.com` from `api.qafiyah.com`.
- Verified bots are exempt, and each Cloudflare data center keeps its own count. A request that a custom rule blocked does not count.
- A full `bun run smoke:prod` from one address can trip it.
- It counts each IPv6 address alone, not by /64, so it does nothing against rotation inside a block. On 2026-09-28, 182 requests from two addresses in one /64 through one data center passed. 180 requests from one address were blocked after about 110.
- A client's new connections can also reach different data centers, which splits its count.

**The website's nginx** applies `limit_req` from `apps/web/nginx.conf`. Every limit answers with the HTML 429 page and `Retry-After: 60`:

- Pages: 20 a minute for each address, with a burst of 80. This counts every page request, but not `/_astro/`, `/api/`, `/account`, or `/auth/`. It also counts paths that end in a file extension (`.png`, `.json`, `.txt`, and the like): Astro renders those that are not files on disk, such as `/poems/x.png`. The few real files there (icons, logo, manifest) are cached for a day, so a reader adds a handful at most. It makes copying the site slow: one address needs about 12 days for the 360,000 poem and poet pages. A reader sends 4 to 20 pages a minute, and the fastest clicking measured on 2026-12-18 sent 83 in one minute, which the burst covers.
- `/api/v1/`: 60 a minute, with a burst of 60. Search, the search filters, loading more results, and a poet's filters all call it. On 2026-12-18 a fast searcher sent at most 55 a minute and 13 in 10 seconds.
- `/api/me`: 180 a minute, with a burst of 60. Every page of a signed-in visitor calls it once, so it has its own limit, apart from search.
- `/account`, `/api/consent`, `/auth/`, and `/poems/random`: 60 a minute, with a burst of 30.
- A verified crawler is never limited. Cloudflare's Request Header Transform Rule "Tell the origin whether the client is a verified bot" sets `X-Verified-Bot` to `true` or `false` from `cf.client.bot` on every request, so a client cannot send its own value. nginx gives a request with `true` an empty key, and `limit_req` does not count an empty key. nginx trusts the header only because the gateway listens on `127.0.0.1`, so every request comes through the Cloudflare Tunnel. The stack smoke run sends `true` on its probes, and checks both cases with a burst.
- `bun run smoke:prod` sends about 110 page requests from one address, more than the burst. It waits out a `429` whose `Retry-After` is 60 seconds or less, and tries again, up to three times in all.
- It counts the exact address, so an IPv6 client that rotates inside its /64 gets a new allowance each time.
- It also holds each address to 10 requests in flight at once (`limit_conn`), on `/api/v1/`, on `api.qafiyah.com` (which has no `limit_req`), and on `mcp.qafiyah.com/mcp`. So one address cannot hold more than half of the API's 20 Postgres connections. The extra requests get the same 429, except on `api.qafiyah.com` and `mcp.qafiyah.com`. There every nginx 429 carries the API's `application/problem+json` body (`TOO_MANY_REQUESTS`), so API and MCP clients always get JSON.
- The MCP server also runs at most 10 requests at once for all callers (`MAX_CONCURRENT_MCP_REQUESTS`). So MCP traffic never holds more than half of those connections. A request past the limit waits, and gets a 503 at the 9-second deadline.

**The API** applies the hourly buckets above to callers of `api.qafiyah.com`:

- The website's server-side calls carry `STATIC_API_KEY_INTERNAL` and skip the buckets.
- The MCP server's calls carry `STATIC_API_KEY_MCP`, and count in buckets of their own ("Static API keys" below).
- The website's browser proxy also sends the visitor's address as `CF-Connecting-IP`, from the `X-Real-IP` that nginx sets. This covers `/api/v1/search`, `/api/v1/poems/random`, and, for a request that names exactly one poet, `/api/v1/poems` and `/api/v1/poems/facets`.
- The API counts those requests for each visitor: `VISITOR_HOURLY_REQUEST_LIMIT` (3,600, nginx's steady rate) an hour for each /64 or IPv4 address, and ten times that for each /48. These buckets are separate from those of anonymous callers.
- Only an address that the website forwards counts. Page renders forward none, so they stay unlimited.
- A search that Cloudflare answers from its cache reaches neither nginx nor the API, so no limit counts it.
- Locally, `bun run dev` has no nginx to set the address, so its proxy stays unlimited. In the Docker stack, every local request reaches nginx as one address. nginx already holds that address to 60 a minute, which is the same 3,600 an hour.
- A refused search is a `429` marked `no-store`. The proxy passes it through, and nginx does not cache it.

### Static API keys

The API's environment holds three static API keys, each generated with `openssl rand -hex 32`. The API checks them before it reads the accounts database:

- `STATIC_API_KEY_INTERNAL` (secret): unlimited, and the only key that opens `/account`. The web server-side renderer and the same-origin search proxy send it. A proxied request that carries a visitor's address counts against that visitor (above).
- `STATIC_API_KEY_FULL` (secret): unlimited on `/v1` only. It is for trusted server clients, smoke tests, and admin tooling. It does **not** open `/account`, so a leak costs corpus reads, never account administration.
- `STATIC_API_KEY_MCP` (secret): the key of the MCP server at `mcp.qafiyah.com`. It is **not** unlimited. Its calls count against the client IP address that the MCP server forwards: `MCP_HOURLY_IP_REQUEST_LIMIT` (600) an hour for each /64 or IPv4 address, and ten times that for each /48. They also count against a total for all MCP calls: `MCP_HOURLY_REQUEST_LIMIT` (20,000) an hour and `MCP_PER_SECOND_REQUEST_LIMIT` (20) a second. It does not open `/account`. The `mcp` service in `docker-compose.yml` takes it from the same variable.

These keys do not touch `qafiyah_accounts` on purpose. So an outage of the accounts database harms only the developer portal, never the website.

**The website and the API read the same `STATIC_API_KEY_INTERNAL`.** Compose and `bun run dev` pass that one variable to both, so the two cannot differ.

The key is server-only: the renderer reads it, and it never reaches the browser. No key of any kind ships in the browser bundle. The browser calls `/api/v1/search`, `/api/v1/poems/random`, `/api/v1/poems`, and `/api/v1/poems/facets` on its own origin. `apps/web/src/lib/api/proxy/allowlist.ts` refuses every other path, and every `poems` or `poems/facets` request that does not name exactly one poet.

### Cursor secret

`CURSOR_SECRET` (secret, `openssl rand -hex 32`) signs the page number inside each list cursor, together with the list and its filters, so a client cannot claim a false page number or carry one to another list. A cursor without a valid signature still opens its page, but with `pageNumber` null. A new value only makes the cursors already handed out lose their page numbers. In production, the API refuses to start without it. Elsewhere, without it, the API makes a random secret at each start, so no key is written in the code.

### The anonymous limit

`ANONYMOUS_HOURLY_REQUEST_LIMIT` sets the bucket for callers without a key, for each address, over `SECONDS_PER_HOUR` (one hour). **Leave it unset in production.** When it is unset, the API uses 60 if `ENVIRONMENT=production`, and an unlimited value everywhere else (`apps/api/src/config.rs::anonymous_hourly_request_limit`). Outside production, there is no Cloudflare in front, and every caller falls into the same bucket.

### Plans

Callers with a key get their limits from the `plans` table in `qafiyah_accounts`, not from the environment. Three limits apply, and a request must pass all three:

- the plan's `hourly_request_limit` for each `SECONDS_PER_HOUR`, counted for each user
- the plan's `per_second_request_limit` for each `PER_SECOND_WINDOW_SECONDS`, counted for each user
- the plan's `hourly_ip_request_limit`, counted for each client address

Only a plan with an `hourly_ip_request_limit` counts by address, and only `free` has one. So a paying customer is never limited for sharing an office address with free accounts.

To change a plan, run `update plans set hourly_request_limit = 1000 where slug = 'free';`. To move a user, run `update users set plan_slug = 'premium' where email = '...';`. Each change takes up to 60 seconds to apply, because `accounts/api_keys/cache.rs` keeps resolved keys for `API_KEY_CACHE_LIFETIME_SECONDS`.

`ENVIRONMENT` matters more than it seems. If it is ever not exactly `production`, the limiter stops working without a message. So `secrets:check` requires it to be exactly `production` in `secrets/prod.enc.env`. An empty internal key would put the site's own server-side renderer in the anonymous bucket of 60 an hour. So in production, the API does not start without `STATIC_API_KEY_INTERNAL` and `STATIC_API_KEY_FULL`, and the website does not start without `STATIC_API_KEY_INTERNAL` and `OAUTH_STATE_SECRET`.

The client address comes from `X-Forwarded-For`, where Cloudflare adds the visitor as the last entry (see `services.md`). The website's nginx reads it and sends it again as `CF-Connecting-IP` over the dedicated `backend` network. The API accepts that header only from a peer in `TRUSTED_PROXIES`, which each Compose file sets to that environment's `backend` subnet (`client_ip.rs`). The API refuses to start in production without it. So a container on the default bridge is counted by its own address, not by a forged header.

### Issued keys

Every other key is a row in the `qafiyah_accounts` database: a SHA-256 hash of the key, and a `prefix` for display. A key has no allowance of its own. The limits come from the owner's plan. So to raise one developer's limit, move them to another plan. Do not edit their key.

To issue a key, run:

```bash
ACCOUNTS_DATABASE_URL=... cargo run -p qafiyah-api --bin issue-api-key -- <email> [label]
```

It uses the same library calls as the account API:

- It normalizes the email, and creates the user if the user is new.
- It refuses a user who already holds `MAX_ACTIVE_API_KEYS_PER_USER` active keys, until one is revoked.
- It prints the raw key once. Only its hash is stored, so nobody can recover the key later.

Two delays are deliberate. Know them before you debug either one:

- A revoked key keeps working for up to 60 seconds (`API_KEY_CACHE_LIFETIME_SECONDS`), because other processes get no signal to clear their cache.
- `usage_hourly` is up to a minute behind, because the counters are written in batches, not on the request path.

### OAuth for the account portal

Sign-in is on `qafiyah.com`, not on the API. So these five variables belong to the **web** service:

```
OAUTH_GOOGLE_CLIENT_ID
OAUTH_GOOGLE_CLIENT_SECRET
OAUTH_GITHUB_CLIENT_ID
OAUTH_GITHUB_CLIENT_SECRET
OAUTH_STATE_SECRET
```

Register these exact redirect URIs with each provider. Otherwise, the provider refuses the callback before it reaches us:

```
https://qafiyah.com/auth/callback/google
https://qafiyah.com/auth/callback/github
```

`apps/web/src/lib/server/account/oauth/providers.ts` fixes the scopes: `openid email profile` for Google, and `read:user user:email` for GitHub. GitHub's `user:email` is required. Without it, `/user/emails` returns 403, and the verified-email check that prevents account takeover cannot run.

`OAUTH_STATE_SECRET` is `openssl rand -hex 32`. It protects only the short-lived OAuth state cookie. So a new value cancels the sign-ins in progress, and nothing else. Sessions are rows in `qafiyah_accounts.sessions`, and a new value does not affect them.

The account portal also depends on `STATIC_API_KEY_INTERNAL`: `lib/server/account/client.ts` sends it to reach `/account/*`. If it is empty, every visitor appears signed out.

For local development, these variables and `STATIC_API_KEY_INTERNAL` must also be in `turbo.json` under `dev.passThroughEnv`. Otherwise, Turborepo hides them from `astro dev`, and the portal acts as if no provider were set up.

## The accounts database

On an empty data volume, `scripts/db/accounts-init.sh` creates the `qafiyah_accounts` role and database on the first boot. The API then runs its Diesel migrations (`apps/api/migrations/`) against that database at startup, so the tables create themselves.

These steps set up its password and backups on a new server:

1. **Set `PG_ACCOUNTS_PASSWORD` in `secrets/prod.enc.env`.** Generate it with `openssl rand -hex 32`. Both the `db` and `api` services guard it with `:?`, so `docker compose` does not start without it. It must not equal `PG_API_PASSWORD`.
2. **Create a private R2 bucket for backups, and a token that only it accepts.**
   - Do not use `qafiyah-assets`, which is public at `cdn.qafiyah.com`. The new bucket gets no public binding and no custom domain.
   - Add a lifecycle rule that deletes `accounts/` objects after 30 days.
   - Add a bucket lock rule on `accounts/` with an age of 30 days, so a leaked token cannot delete or replace a recent backup.
   - Create an R2 API token with object read and write on that bucket only, not the deploy token. Then a compromised VPS cannot reach the public asset bucket. The token gives an access key ID, a secret access key, and the S3 endpoint.
3. **Set the `ACCOUNTS_BACKUP_*` values in `secrets/prod.enc.env`, then install the timer.** See "Accounts database backups" in `docs/deployment/services.md`. It lists the variables, the two install commands, and how to restore.

If a volume already holds data but has no accounts database, the initdb script never runs. This happens because Postgres runs `/docker-entrypoint-initdb.d` only on an **empty** volume. In that case, run its SQL once against the live container:

```bash
docker compose exec db psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
\getenv accounts_pw PG_ACCOUNTS_PASSWORD
SELECT 'CREATE ROLE qafiyah_accounts LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qafiyah_accounts')
\gexec
SET pg_stat_statements.track_utility = off;
SET log_statement = 'none';
SET log_min_error_statement = 'panic';
ALTER ROLE qafiyah_accounts WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'accounts_pw';
SQL

docker compose exec db psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
SELECT 'CREATE DATABASE qafiyah_accounts OWNER qafiyah_accounts'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'qafiyah_accounts')
\gexec
SQL
```

To check the tables after the next API start, run `docker compose exec db psql -U "$POSTGRES_USER" -d qafiyah_accounts -c '\dt'`.

To check that the whole path works after a deploy, run:

```bash
curl -si https://api.qafiyah.com/v1/meters | grep -i x-ratelimit
```

Expect `x-ratelimit-limit: 60`. If it shows a very large number, `ENVIRONMENT` is not `production`.
