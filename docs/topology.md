# Topology

This is a diagram-first map of the whole system. It shows who uses the system, what runs where, and what talks to what. This page gives the big picture. Each section links to the doc that has the details.

The diagrams follow the [C4 model](https://c4model.com). They all come from one model, `docs/architecture/workspace.dsl`. `bun run docs:diagrams` renders each view of the model to an SVG in `docs/architecture/generated/structurizr/`. Change the model, never the SVGs. After a change to `docs/architecture/` or `scripts/docs/`, run `bun run docs:diagrams:check` (it needs Docker). CI does not run it.

> The rule of `docs/deployment/README.md` applies here too: keep this file and the model free of secrets. Write no credentials, tokens, real IP addresses, or Cloudflare account or tunnel IDs.

## System context

![System context: readers, API developers, and the maintainer, and the external systems Qafiyah depends on](architecture/generated/structurizr/context.gen.svg)

Readers, API developers, and AI assistants reach Qafiyah through Cloudflare. Assistants call the MCP server at `mcp.qafiyah.com`. Poet avatars come directly from the part of Qafiyah that Cloudflare hosts (`cdn.qafiyah.com`). Browser error reports go directly to Sentry. Page views go to PostHog through its managed proxy (`ix.qafiyah.com`). Developers sign in with Google or GitHub.

## Containers

![Containers: the edge gateway, website, API, MCP server, databases, search index, search indexer, and avatar store](architecture/generated/structurizr/containers.gen.svg)

Everything except the avatar store runs in one `docker compose` project on the VPS. The project has six networks:

- `edge`: the edge gateway and the website.
- `backend`: the website, the API, and the MCP server.
- `default`: the API, Postgres, the search indexer, the monitor-role job, the two exporters, and Prometheus.
- `observability`: Prometheus, Grafana, Loki, Tempo, and Alloy.
- `metrics`: the website, the MCP server, Prometheus, and the blackbox exporter. It carries the website's metrics push, the MCP server's metrics, and their health probes.
- `traces`: the API, the MCP server, and Tempo. It carries their traces, and keeps the website away from Tempo.

The website shares no network with Postgres. The API trusts forwarded visitor addresses only from `backend`, and only the website, the API, and the MCP server are on that network. The MCP server forwards a caller's address only when it came from the website's nginx (`TRUSTED_PROXIES`).

Three hosts never touch the VPS, the WAF, or the Compose stack:

- `cdn.qafiyah.com` serves poet avatar images directly from R2 (`poets/<slug>/avatar.webp`). See `data/avatars/README.md`.
- `ix.qafiyah.com` is PostHog's own managed reverse proxy, set up on the Cloudflare side. This repo has no code for it.

## Production deployment

![Production deployment: Cloudflare, then the tunnel into cloudflared on the VPS, then the Compose project](architecture/generated/structurizr/deployment.gen.svg)

Nothing is reachable from outside, not even SSH. `cloudflared` dials out to Cloudflare, every request arrives through the tunnel, and every listener binds to loopback.

The observability containers run in the same Compose project (next section). A dev copy of the stack can share the VPS, under its own project, `qafiyah-dev`, with its own containers, ports, and volumes. The mechanics, the zero-downtime rolling deploy, and the security posture are in `docs/deployment/architecture.md`.

## Observability

![The observability stack: Prometheus, Grafana, Loki, Tempo, Alloy, the exporters, and what they watch](architecture/generated/structurizr/observability.gen.svg)

The observability stack is private. Grafana listens on loopback. To reach it, run `bun run observe`, which forwards a port over SSH through the tunnel.

- The dashboards, the retention, and what each exporter reads are in `apps/observability/AGENTS.md`.
- The ports, the healthchecks, and the details of each service are in `docs/deployment/services.md`.

## Flows

### A website search

![A website search, from the search island through Cloudflare, the edge gateway, the website, and the API to the search index](architecture/generated/structurizr/search.gen.svg)

Cloudflare never caches `/api/`. So the website's nginx is the one shared cache for searches.

The browser never holds an API key. The website's proxy forwards only the paths on its allowlist, and adds the internal key itself (`docs/exceptions.md`, "Two API clients, and no key ever reaches the browser"). `docs/search.md` explains how ranking works.

### A poet page and its filters

![A poet page rendered on the server, then a filter change refetched in place through the proxy](architecture/generated/structurizr/poet-filters.gen.svg)

The first render is on the server. After that, a change of meter, rhyme, or theme fetches the list again in place, through the same proxy. The proxy forwards `poems` and `poems/facets` only for a request that names exactly one poet (`docs/exceptions.md`, "The poet page's poem list updates in place").

### A forced reindex

![A forced reindex: the maintainer starts the indexer, which streams the corpus into the search index and commits](architecture/generated/structurizr/reindex.gen.svg)

The indexer rewrites the index and commits once, at the end. So searches keep seeing the old documents until then. When and how to force a reindex is in `apps/search-indexer/AGENTS.md` and `docs/deployment/services.md`.

## Components

### API

![The API: HTTP layers, routes, request parsing, contract, domain, accounts, and the Postgres and search index adapters](architecture/generated/structurizr/api-components.gen.svg)

This diagram comes from the "Shape" section of `apps/api/AGENTS.md`, which says what each part owns.

### Website

![The website: nginx, pages, the catalog client, the API proxy, identity, islands, and request metrics](architecture/generated/structurizr/web-components.gen.svg)

This diagram comes from the "Shape" section of `apps/web/AGENTS.md`.

## Data topology

There are three independent stores, with different roles:

- **Postgres** is the source of truth for poems, poets, and every taxonomy table.
- **The search index** is derived from Postgres. `search-indexer` rebuilds it fully, and the deploy installs a prebuilt copy from R2 when one matches (`data/index/`). Nothing backs it up directly. `bun run reindex` or `bun run reindex:prod` makes it again from Postgres when necessary.
- **R2** is object storage for poet avatar images. It is independent of Postgres: `poet.has_avatar` refers to an image, but Postgres does not store it.

`data/` holds the READMEs of the data that is hard to make again. The snapshots themselves live in the private R2 bucket `qafiyah-data`, and `bun run data:pull` downloads them:

- `data/db/`: versioned Postgres dump snapshots, and the committed 100-poem sample. Scripts handle them (`bun run dev`, `bun run db:reset`, `bun run db:reseed`, and the database seeds itself). See `data/db/README.md` and `data/db/MAINTAINERS_GUIDE.md`.
- `data/avatars/`: versioned snapshots of the avatar zip, with the same directory names as `data/db/`. See `data/avatars/README.md`.
- `data/feelings/`: versioned snapshots of the feelings that a language model gave each classical verse. See `data/feelings/README.md`.

## Codebase topology

| Package               | Language                                           | Uses                             |
| --------------------- | -------------------------------------------------- | -------------------------------- |
| `apps/api`            | Rust                                               | `crates/search`, `crates/corpus` |
| `apps/search-indexer` | Rust                                               | `crates/search`, `crates/corpus` |
| `apps/mcp`            | Rust                                               | nothing                          |
| `apps/web`            | TypeScript (Astro + React)                         | `packages/tsconfig`, `config.ts` |
| `apps/inspector`      | TypeScript, dev-only                               | `packages/tsconfig`, `config.ts` |
| `apps/edge-gateway`   | nginx config                                       | nothing                          |
| `apps/observability`  | Prometheus, Loki, Tempo, Alloy, and Grafana config | nothing                          |

- Turborepo runs the TypeScript workspace (`apps/*` and `packages/*`).
- A separate Cargo workspace covers the Rust side (`apps/api`, `apps/search-indexer`, `apps/mcp`, `crates/search`, `crates/corpus`).
- `apps/edge-gateway` is configuration only, with no build step: an nginx image and a template override.
- `apps/observability` is also configuration only: the Prometheus, Loki, Tempo, Alloy, and Grafana images, with their configuration and dashboards.

The conventions are in `docs/code-conventions.md`, `docs/typescript-conventions.md`, and `docs/rust-conventions.md`. `README.md` ("Documentation map") lists the `AGENTS.md` of each component.

## CI/CD topology

**Every push and pull request to `main` or to a version branch (`v2`, `v3`, and so on)** runs `.github/workflows/ci.yml`:

- `bun run ci --no-docker` always runs. It covers the static checks, the types and repo checks, the TypeScript and Rust tests, clippy, and the contract snapshots.
- Each Docker phase runs as its own job, only when the change touches something that the phase uses:
  - `db`: the database-backed tests.
  - `origin`: the dev smoke, with its Schemathesis run of every documented API example.
  - `stack`: the stack smoke. It runs only on pull requests into `main` (so on the release pull request), and on a manual run. A push to `main` skips it: the deploy accepts the release pull request's run for the same files. It mirrors a deploy, and only a release deploys.
- A `changes` job compares the changed files with a skip list for each phase, with `dorny/paths-filter`.
  - A push that touches only these files runs the gate alone: docs, agent guides, repo templates, lint configuration that only the gate reads, or the encrypted secrets.
  - A change to the website only skips `db`.
  - A path on no skip list runs every phase that its branch allows. A manual run (`workflow_dispatch`) runs them all.
- The Docker phases run on the committed 100-poem sample, so they need no secrets and no R2 token.
- The Rust images build their dependencies in a layer of their own, with cargo-chef (`apps/*/Dockerfile`). The GitHub Actions cache keeps that layer, so a code change compiles only the workspace crates. Only a change to `Cargo.lock` or a manifest builds the dependencies again.
- CI builds the dev profile without debug info (`CARGO_PROFILE_DEV_DEBUG=0`), so its `target/` and its cache stay small.
- The `Changes` job checks out without file contents (`filter: blob:none`), so its fetch of up to 100 commits to find the changed files stays small.

Two other workflows run on pull requests:

- `.github/workflows/gitleaks.yml` scans every push and pull request for committed secrets.
- `.github/workflows/labeler.yml` adds component and topic labels to every pull request, from the files that it changes, by the rules in `.github/labeler.yml`. It uses `actions/labeler` on `pull_request_target`. That reads the list of changed files and the rules through the API, and never checks out the code of the pull request.

**Docker images build on each push to `main`** (`.github/workflows/images.yml`). There is one matrix job for each service. Each job pushes its image to GHCR as `ghcr.io/raaqimorg/qafiyah-<service>:<commit sha>`, with provenance, an SBOM, and a signed build attestation. Its build cache is the GitHub Actions cache of `main`, which other branches cannot write. Only these jobs can write packages, and only they run in the `production` environment, which holds the Sentry token and accepts only `main`. Locally, `bun run build:images` builds the same images alone, and `bun run ci` builds them as part of the stack smoke.

**Work merges into the open version branch, and a release merges that branch into `main`** (`docs/pull-requests.md`, "Versions and releases"). **A merge into `main` does not deploy.** The production deploy is a separate, manual, ordered step: `bun run deploy`, with the runbook in `.claude/skills/deploy/SKILL.md`. It refuses a commit whose CI run on `main` did not pass. After a release, the release pull request's passed run counts, because it tested the same files. It also refuses a commit whose Images run did not pass. It connects to the VPS over SSH, pulls the images of that commit, and replaces `api` and `web` with zero downtime. See `docs/deployment/README.md`.

## External services

| Service    | Role                                                                                 | Reached via                                  |
| ---------- | ------------------------------------------------------------------------------------ | -------------------------------------------- |
| Cloudflare | DNS, TLS, Tunnel (ingress), R2 (object storage), cache, custom, and rate limit rules | all subdomains, `cdn.`                       |
| Sentry     | Error and session tracking for the API and the website                               | directly from the servers and the browser    |
| PostHog    | Product analytics                                                                    | `ix.qafiyah.com` (Cloudflare-managed)        |
| GitHub     | Source hosting, Actions CI, secret scanning, developer sign-in                       | `.github/workflows/`; OAuth from the website |
| Google     | Developer sign-in                                                                    | OAuth from the website                       |

## See also

- `docs/architecture/workspace.dsl`: the C4 model that these diagrams come from.
- `README.md`: an overview of the components, and a quick start.
- `AGENTS.md`: the repo layout and an index of the conventions.
- `docs/deployment/README.md`: the entry point for deploys and operations. It splits into the `docs/deployment/*` files linked above.
- `data/README.md`: the two `data/` subsystems.
