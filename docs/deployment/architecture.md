# Deployment Architecture

Production is one small Linux VPS behind Cloudflare. **Nothing is reachable from outside, not even SSH.** The web, the API, and SSH all arrive through a Cloudflare Tunnel, and `cloudflared` only dials _out_. Every listener (`sshd` and every container port) binds to `127.0.0.1`.

## How traffic gets in

`docs/topology.md` ("Production deployment") draws the path. This section explains how it works.

`cloudflared` runs as a **systemd service**. It dials out to Cloudflare, so there are no inbound ports 80, 443, or 22. `/etc/cloudflared/config.yml` sets the routing:

- `qafiyah.com` and `www` go to `localhost:80`.
- `api.qafiyah.com` goes to `localhost:80`.
- `mcp.qafiyah.com` goes to `localhost:80`.
- `ssh.qafiyah.com` goes to `ssh://localhost:22`.
- Every other host gets 404.

To see the tunnel's name and id, run `cloudflared tunnel list`.

**The `gateway` container is the only gateway.** Every host enters on `127.0.0.1:80`, a plain nginx proxy:

- It proxies every request to the website's nginx over a dedicated `gateway` network, as `web-gateway:8080`.
- It keeps the original `Host`, so the website's nginx routes by it. The apex goes to the Astro server-side renderer. `api.*` goes to the `api` container over a dedicated `backend` network, as `api-backend:8787`. `mcp.*` goes to the `mcp` container over the same network, as `mcp-backend:8788`, and only its `/mcp`, `/robots.txt`, and `/llms.txt` paths; every other path answers 404.
- The website's nginx, the API, and the MCP server have no host port. Each is reachable only inside its networks.
- The tunnel configuration points at `localhost:80`.

SSH clients connect with `ProxyCommand cloudflared access ssh --hostname ssh.qafiyah.com`.

The trade-offs: there is no public port to fall back on, so if the tunnel is down, SSH is down too. The path also has one extra hop (gateway to web). So if the gateway crashes, the whole site is down until `restart: unless-stopped` starts it again.

## The stack (`/opt/qafiyah`, `docker compose`, 14 containers)

`docker-compose.yml` holds the definitive service definitions, the pinned image versions, and the ports.

| Container                                               | Role                                     | Host bind (loopback)      | Public?     |
| ------------------------------------------------------- | ---------------------------------------- | ------------------------- | ----------- |
| `qafiyah-gateway`                                       | nginx proxy (gateway)                    | `127.0.0.1:80`            | via tunnel  |
| `qafiyah-web-N`                                         | Astro SSR + nginx (Host routing)         | none (`web:8080`)         | via gateway |
| `qafiyah-api-N`                                         | Rust / axum API (mounted at `/v1`)       | none (`api-backend:8787`) | via nginx   |
| `qafiyah-mcp-N`                                         | Rust MCP server (at `/mcp`)              | none (`mcp-backend:8788`) | via nginx   |
| `qafiyah-db` (renamed `qafiyah-db-<N>` after a restore) | PostgreSQL                               | `127.0.0.1:5433`          | **no**      |
| `qafiyah-search-indexer`                                | builds the search index from Postgres    | none (init job)           | **no**      |
| `qafiyah-db-monitor-role`                               | ensures the `qafiyah_monitor` role       | none (init job)           | **no**      |
| `qafiyah-postgres-exporter`                             | `pg_stat_statements` and Postgres health | none (`:9187`)            | **no**      |
| `qafiyah-blackbox-exporter`                             | `/healthz` probes of api, web, and mcp   | none (`:9115`)            | **no**      |
| `qafiyah-prometheus`                                    | metrics store, scrapes, OTLP receiver    | none (`:9090`)            | **no**      |
| `qafiyah-grafana`                                       | the eight dashboards (admin login)       | `127.0.0.1:3000`          | **no**      |
| `qafiyah-loki`                                          | container logs, kept 7 days              | none (`:3100`)            | **no**      |
| `qafiyah-tempo`                                         | traces, kept 3 days                      | none (`:3200`, `:4318`)   | **no**      |
| `qafiyah-alloy`                                         | log shipping, container and host stats   | none (`:12345`)           | **no**      |

The last eight containers are the private observability stack (`apps/observability/AGENTS.md`). To open it, run `bun run observe`. It forwards a port over the existing SSH connection, which goes through the tunnel.

- **The database seeds itself** on the first boot, from the newest dump in `data/db/` (downloaded from the R2 bucket `qafiyah-data`). This happens only when the data volume is empty.
  - In production, `bun run db:reseed <dump-folder>` forces a restore. It downloads that dump, deletes every other dump on the server, and restores the dump into a second database beside the live one, with the restore script of the synced checkout. It unpacks the prebuilt search index of that dump beside the live one, swaps the two databases in one transaction, and only then moves the new index into place (`scripts/db/restore-and-swap.sh`). If the swap fails, the old database and its index stay live. If the index move fails, the script swaps the databases back. In dev, `bun run db:reset` forces a restore.
  - After a restore, the script renames the running container to `<container>-<dump-number>` (for example, `qafiyah-db-0019`). So `docker ps` shows which dump is live.
  - `container_name` in the Compose files does not change. Compose keeps track of the container by its own labels.
- **`search-indexer`** is a one-shot init job. To force a reindex, see `apps/search-indexer/AGENTS.md` and `docs/deployment/services.md`.

### Isolation of production from dev (both on one host)

The bare `docker compose` commands, and `scripts/deploy/vps.sh` and `scripts/db/reseed.sh`, act on the **production** stack. Only `docker-compose.yml` defines it: the project `qafiyah`, the containers `qafiyah-*`, the host ports `5433` and `80`, and the volumes `qafiyah-db-data` and `qafiyah-search-index`.

Every **dev** command goes through `scripts/dev/compose.sh`: `bun run dev`, `up`, `down`, `db:up`, `db:reset`, and `reindex`. This script sets a separate project (`qafiyah-dev`), and adds `docker-compose.dev.yml`. That file moves everything into a `-dev` namespace: the containers `qafiyah-dev-*`, the host ports `5434` and `8090`, and the volumes `qafiyah-dev-*`.

So a dev clone can run **on the same VPS** without a collision. A dev `down -v` or `db:reset` can only wipe `qafiyah-dev-*` volumes. Nothing changes `docker-compose.yml` for dev, so a deploy never changes the identity of production.

## Deploy mechanics (what `bun run deploy` does)

`.claude/skills/deploy/SKILL.md` has the ordered procedure. This section shows what happens inside it.

The deploy uploads its steps over SSH to a temporary file on the host. It runs that file with stdin from `/dev/null` (`remote_exec` in `scripts/lib/remote.sh`, which `db:reseed` and `reindex:prod` also use). So a step that reads stdin, such as `docker compose exec`, cannot consume the steps after it. In `/opt/qafiyah`, it runs these commands, for the `origin/main` commit that it checked on the dev machine:

```bash
git fetch --depth 1 origin <sha>
git reset --hard <sha>
./scripts/secrets/pull.sh prod                                   # write .env, with IMAGE_TAG and SENTRY_RELEASE from the checked-out commit
pull_verified_images <sha> <service>@<digest>...                # pull each image by the digest that its attestation names, and tag it <sha>; the old stack keeps serving
docker compose up -d --no-deps db gateway \
  db-monitor-role postgres-exporter blackbox-exporter \
  prometheus loki tempo alloy grafana                                 # update the services that are not rolled
# then, for each mounted configuration file that changed since the last deploy (refs/deployed):
#   the gateway template: rendered again inside the running gateway, then nginx -t and nginx -s reload
#   prometheus.yml, rules.yml, loki.yml, tempo.yml, config.alloy, grafana/: docker compose up -d --no-deps --force-recreate <service>
./scripts/data/index-install.sh <dump> qafiyah               # download and swap in the prebuilt search index of the current dump, if the volume lacks it and the bucket has it
# then a rolling replace of api, then web (see rollout() in scripts/lib/rollout.sh):
#   docker compose up -d --no-deps --no-recreate --scale api=2 api   # add a new replica
#   <wait until the new replica's healthcheck passes>                # the old one keeps serving
#   docker stop/rm <old api id>                                      # remove the old one
curl -fsS -H 'Host: qafiyah.com' 'http://127.0.0.1:80/api/v1/poems/random?option=slug' -o /dev/null   # gateway smoke gate
curl -fsS -H 'Host: api.qafiyah.com' 'http://127.0.0.1:80/v1/poems/random?option=slug' -o /dev/null
curl -fsS -H 'Host: mcp.qafiyah.com' -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' 'http://127.0.0.1:80/mcp' -o /dev/null
docker compose ps
docker image prune -af --filter until=168h --filter label=org.opencontainers.image.source=https://github.com/raaqimorg/qafiyah   # remove unused app images older than a week
```

**The server never builds.** `docker-compose.yml` names each app image as `ghcr.io/raaqimorg/qafiyah-<service>:${IMAGE_TAG}`, and it has no `build:` section. So `docker compose` on the server can only pull. `./scripts/secrets/pull.sh prod` writes `IMAGE_TAG` (the full SHA of the checked-out commit) and `SENTRY_RELEASE` (its short SHA) into `.env`, so every compose command on the server uses the images of the deployed commit, even after a manual `.env` regeneration. The Images workflow (`.github/workflows/images.yml`) builds the four images on each push to `main` and pushes them to GHCR, tagged with the full commit SHA. `bun run deploy` refuses a commit whose Images run did not pass. It then checks each image's build attestation with `gh attestation verify` on the dev machine: the image must come from `images.yml` on `main`, on a GitHub-hosted runner. The server pulls each image by the verified digest and tags it with the commit, so it runs exactly the attested image. `bun run db:reseed` does the same for `api`, `search-indexer`, and `web`. `docker-compose.dev.yml` adds the `build:` sections for dev and CI.

Back on the dev machine, `check_public_health` (`scripts/lib/remote.sh`) does a final check:

- It requests `https://qafiyah.com/api/v1/poems/random?option=slug` and `https://api.qafiyah.com/v1/poems/random?option=slug` through Cloudflare, with a few retries.
- The deploy fails if either one does not answer 200. `db:reseed` ends with the same check.
- These checks, like the gateway smoke gate, use a path that reaches the API and Postgres. The gateway image answers `/healthz` itself for every host, so a `/healthz` check would pass with `web` or `api` down.
- The live random poem is `no-store`, so no cache can answer it either.

Last, the deploy runs `bun run smoke:prod`: every smoke probe through Cloudflare, one request at a time, and the OpenAPI conformance run. The deploy is already recorded in `refs/deployed` by then, so a failure here means the new code is live and a probe found a problem. Fix it forward, or deploy the previous commit.

After that, the script removes the app images that no container uses and that are older than a week. Images of the last week stay, so a rollback to a recent commit pulls nothing. It then prints a one-line summary of what else can be removed. This is the **only** thing that a deploy ever deletes. It never deletes images in use, containers, or named volumes, and it never touches the database or the search index. To remove the rest by hand, run `docker system prune`, which also keeps the volumes. It also removes stopped containers, including the finished one-shot jobs.

**Zero downtime.** The `rollout()` helper in `scripts/lib/rollout.sh` needs no plugin. `bun run deploy` rolls `api`, `mcp`, and `web` with it, and `bun run db:reseed` rolls `api` and `web` after its database swap. It works like this:

1. It adds new replicas on the new image, as many as `scale` in `docker-compose.yml` says (2 for `web`, 1 for `api` and `mcp`).
2. It waits until the new replicas pass their healthcheck.
3. It removes the old replicas by id, one every 7 seconds. The gateway tries a failed request again only once, and it can keep the address of a removed replica for 5 seconds. So two replicas must not stop together. Replicas that a failed rollout left behind go away at the next deploy.

**The website always runs two replicas.** Bun renders pages on one CPU core, and the server has four. On 2026-12-22, a burst of about 70 requests a second filled the core of a single new replica during a deploy, and visitors got errors. Two replicas served the same burst at about 70% of a core each. The website's nginx counts its rate limits (`limit_req`) in each replica, so a visitor's real limit is up to twice the configured value. The Cloudflare rate limit in front of it does not change.

For the overlap to serve traffic, both nginx hops look up their upstream for each request, instead of keeping the IP from startup. The gateway proxies `web-gateway:8080` through an nginx variable (`apps/gateway/default.conf.template`). The website's nginx proxies `api-backend:8787` the same way (`apps/web/nginx.conf`). Both use `resolver 127.0.0.11 valid=5s`. For up to 5 seconds after a rollout removes a replica, they can still pick its IP. So both use a connect timeout of 2 seconds, and try the request once more on the live replica (#323).

Because the rollout scales `web` and `api`, they have **no `container_name`**. Their replicas are `qafiyah-web-2` and so on, so address them by service name. They also have **no host port**; they only `expose` one.

The rollout is **fail-safe**. The old replica stops only after the new one is healthy. So a bad build stops the deploy while the old container still serves. The stateful and init services (`db`, `search-indexer`) and the `gateway` are updated in place. The `gateway` is never recreated by a deploy, unless its Compose configuration changes. A recreate takes the gateway down for about 20 seconds, while the old container waits for its open connections.

**Mounted configuration files.** A running container keeps the old copy of a single mounted file after `git reset --hard` replaces it, and `docker compose up` does not notice a change in its contents. So the deploy compares the deployed commit (the git ref `refs/deployed` on the server, which it moves after each successful deploy) with the new one (#338):

- A changed gateway template is applied in the running `gateway` with the image's own rendering scripts, then `nginx -t` and a graceful `nginx -s reload`, so traffic does not stop. If `nginx -t` fails, the old rendered file goes back, and the deploy stops.
- A changed `prometheus.yml` or `rules.yml` recreates Prometheus. A changed `loki.yml`, `tempo.yml`, `config.alloy`, or Grafana provisioning recreates that service. None of them serves visitors.
- `db` is never recreated this way. Its restore scripts run only on the first boot, and `db:reseed` pipes in the current one.

**Rate limits are counted in each process, so a rollout briefly doubles them.** The limiter is an in-memory map in each `api` container (`apps/api/src/rate_limit/`).

- While `rollout()` runs both the old and the new replica, each keeps its own windows. So every caller's real request limit is up to twice the configured value until the old replica stops.
- The counts of the old replica are lost, not merged.
- This is accepted, because the rollout window limits it and it corrects itself.
- It becomes a real problem only if `api` ever runs with more than one replica all the time. That would multiply every plan's limit, with no error and no log line. The fix at that point is to move the limiter's state out of the process.

The volumes persist, and a failed build leaves the running stack as it was. **Bun is not installed on the host.** The `bun run ...` scripts run only on a dev machine. On the server, use plain `docker compose`. The one exception is a major version upgrade of a stateful store (see `docs/deployment/troubleshooting.md`).

## Security posture

- **Nothing is reachable from outside, not even SSH.** The web, the API, and SSH arrive over the tunnel, and `cloudflared` only connects out. Every listener binds to `127.0.0.1`, so SSH, the database, and the search indexer are never public. A port published on `0.0.0.0` goes around the firewall, so keep every bind on loopback. This is deliberate everywhere.
- The host has a baseline of hardening. The exact rules are on the server.
  - The inbound firewall denies everything by default, and has **no** allow rules. `sshd` listens on loopback only, and the tunnel reaches it.
  - SSH accepts keys only, and bans repeated failed logins.
  - Security updates install automatically.
  - Swap prevents out-of-memory failures in Postgres.
- Every service has a `mem_limit`, `cpus`, and `pids_limit` in `docker-compose.yml`. Postgres also has a `mem_reservation`. The limits fit the server: 4 vCPUs and 8 GB of RAM, measured on 2026-10-05. So a leak or a fork storm in one container cannot bring down the whole host. `api` and `search-indexer` also run with `read_only: true`.
- Base images are pinned by tag, not by digest, on purpose. Floating `-alpine` tags pick up security patches of the base OS on each rebuild. The application dependencies are locked by `--locked` (Rust) and `--frozen-lockfile` (Bun). When a specific base revision matters, change the tag explicitly.
- Alloy mounts the Docker socket, the containerd socket, and the host's `/`, `/proc`, `/sys`, and `/var/lib/docker`, all read-only, to read every container's logs and stats.
  - So if an attacker takes over Alloy, they have the equivalent of root. Alloy publishes no port, and joins only the `observability` network.
  - Loki keeps visitor addresses, request URIs, and search text for 7 days.
  - Alloy ships at most 10 lines a second for each service, beyond a burst of 2,000. So a flood of requests keeps Loki under about 1 GB.
- The observability stack adds nothing public:
  - Grafana binds `127.0.0.1:3000`, and joins only the `observability` network, with Prometheus.
  - The API's metrics port (`9464`) is reachable only on the internal networks.
  - Prometheus's OTLP receiver is on `default`, and on `metrics`, which is the website's only way to reach it.
  - The exporters use their own monitor credentials (`PG_MONITOR_PASSWORD`), with read-only monitoring rights.
- To check exposure, run `ss -tulpn | grep -vE '127\.0\.0\.1|\[::1\]'`. It must show **no** public listeners, only the outbound QUIC sockets of `cloudflared`. To see the firewall, run `ufw status verbose`.
