# Scripts Agent Guide

This directory holds the repo tooling and the CI checks: Bun and TypeScript on Effect, with some bash wrappers.

- Every routine entry point is a `bun run <name>` script in the root `package.json`. Use those names, not paths, so the flags and the working directory are handled in one place.
- `bun run test:scripts` and `bun run types:scripts` cover this directory. Tests are next to their module, as `*.test.ts`.
- `scripts/ci.ts` is the whole quality gate (`bun run ci`).
  - `--no-docker` skips the Docker phases, `--docker-only` runs only those, and `--phase <name>` runs one phase. `ci/phases.ts` selects the phases from these flags.
  - GitHub Actions runs it on every push and pull request. The non-Docker phases run in one job. Each Docker phase runs in its own job, and is skipped when the change touches nothing that the phase uses.
- `scripts/observe.sh` (`bun run observe`) opens an SSH port forward to the production Grafana (`apps/observability/AGENTS.md`).

| Directory     | What is here                                                                                                               | `bun run` names                                                                                                              |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `check/`      | repo-shape checks and the wrappers for the external linters (see below)                                                    | `check:*`                                                                                                                    |
| `dev/`        | the local stack (see below)                                                                                                | `dev`, `doctor`, `dev:preflight`, `db:up`, `db:reset`, `up`, `down`, `clean`, `agents:link`, `request-limit`, `rust:test:db` |
| `db/`         | the dump lifecycle, the Diesel schemas, and the SQL functions (see below)                                                  | `db:reseed`, `db:schema`, `db:schema:check` (see below for the rest)                                                         |
| `data/`       | the download and upload of the snapshots and the search index in the R2 bucket `qafiyah-data` (`data/README.md`)           | `data:pull`, `data:push`, `index:push`                                                                                       |
| `search/`     | search: reindex (dev and prod), the relevance and poet-name cases and the diff of two runs, a container's memory footprint | `reindex`, `reindex:prod`, `search:*`                                                                                        |
| `docs/`       | the C4 diagrams (see below)                                                                                                | `docs:diagrams`, `docs:diagrams:check`                                                                                       |
| `openapi/`    | the generated OpenAPI document, and the generated TypeScript client types                                                  | `openapi:*`                                                                                                                  |
| `well-known/` | renders the `well-known/*` templates into the website's generated module                                                   | `well-known:generate*`                                                                                                       |
| `secrets/`    | the SOPS and age wrappers, and the secrets schema (`schema.ts` is the single list of allowed keys)                         | `secrets:*`                                                                                                                  |
| `smoke/`      | black-box HTTP probes against a dev or prod stack (see below)                                                              | `smoke:dev`, `smoke:stack`, `smoke:prod`                                                                                     |
| `api/`        | the Schemathesis runs, the breaking-change and mutation checks, and the comparison of two API builds                       | `api:conformance`, `api:fuzz`, `api:breaking`, `api:mutants`, `api:compare`                                                  |
| `deploy/`     | the VPS deploy, and the image build for each service that the Images workflow uses                                         | `deploy`, `build:images`                                                                                                     |
| `ci/`         | phase selection for `ci.ts` (`--phase`, `--no-docker`, `--docker-only`)                                                    | `ci`                                                                                                                         |
| `accounts/`   | the accounts-database backup, and the systemd timer that runs it on the VPS                                                | none (a systemd timer, see `docs/deployment/services.md`)                                                                    |
| `corpus/`     | the translations, the popularity pull, the feelings classification, and the meter report (see below)                       | `corpus:*`                                                                                                                   |
| `lib/`        | shared helpers (see below)                                                                                                 | none                                                                                                                         |

## Rules for TypeScript scripts

Every TypeScript script runs on Effect 4 (`docs/exceptions.md`, "Scripts run on Effect"). `bun run check:effect` enforces these rules, and the CI `checks` phase runs it.

- An entry point ends with `runScript(...)` from `lib/run-script.ts`. It provides the Bun services and the HTTP client, prints a typed error's message, and sets the exit code. Do not call `process.exit`.
- Parse arguments with `Command`, `Flag`, and `Argument` from `effect/cli`, and read the environment with `Config`. Wrap a secret in `Config.Redacted`.
- Spawn through `lib/command.ts` (`run`, `capture`, `output`, `requireTool`), or `ChildProcess` from `effect/process` for a long-running child in a scope. Do not use `Bun.spawn` or `Bun.$`.
- Use `FileSystem` from `effect` for files, and `HttpClient` from `effect/http` for requests. Do not use `node:fs`, `Bun.file`, `Bun.write`, or `fetch`.
- Decode every outside input (JSON, a command's output, a model reply) with a `Schema`. `lib/json.ts` has the helpers. Do not use `JSON.parse`.
- Fail with a `Schema.TaggedError` from `lib/errors.ts` (`CommandFailed`, `ToolMissing`, `CheckFailed`, `UsageError`), or a module's own tagged error. Do not `throw`.
- Do not use `async`, `await`, `try`, `new Promise`, `.then`, or `console`. Use `Effect.gen`, `Effect.try`, `Effect.tryPromise`, and `Console`. Tests may use `async` and `await`.
- A pure function returns Effect's `Result`. Tests unwrap it with `Result.getOrThrow`.
- Open a resource with `Effect.acquireRelease` or a scoped constructor, so that it closes when the script fails or is interrupted.

## Rules for shell scripts

Keep a script in bash only when it mostly runs other commands (Docker, git, rclone, ssh), or runs inside a container or on the VPS.

- Start each executable script with these three lines. The ERR trap prints the file, the line, and the command that failed. Bash 4.4 or later is needed for `inherit_errexit`.

  ```bash
  set -Eeuo pipefail
  shopt -s inherit_errexit
  trap 'echo "${BASH_SOURCE[0]}:${LINENO}: ${BASH_COMMAND} failed with exit $?" >&2' ERR
  ```

- A file that only holds functions (`lib/*.sh`, `data/r2.sh`, `secrets/lib.sh`) sets no options. The script that sources it sets them.
- Do not hide a command's exit status. Capture its output in a variable first (`listed="$(git rev-list ...)"`), and then read the variable. A process substitution such as `< <(git rev-list ...)` hides the failure.
- `bun run check:shell` runs ShellCheck with `.shellcheckrc`: every default check, plus `check-extra-masked-returns` and `require-double-brackets`. A `# shellcheck disable=...` directive gives its reason on the same line.

## Details

- `check/` holds these checks:
  - the import boundaries between apps, and the constants that must stay the same in `config.ts` and the Rust crates
  - file naming, and parent-relative imports
  - the Rust toolchain pin and its keys
  - ShellCheck over every tracked shell script (found by `.sh` or by shebang), hadolint over every Dockerfile, actionlint over every workflow, and the SQL syntax check
  - the clippy wrapper behind `rust:lint`
  - the optional commit identity guard and forbidden-terms guard. The husky hooks call them directly (`docs/development.md`, "Committing").
- `dev/` holds these parts:
  - `run.ts` (`bun run dev`), and the Compose wrapper with the default dev credentials
  - the prerequisites check (`doctor.ts`, `bun run doctor`): each tool and its minimum version, in three groups (to run the site, to commit, optional). `bun run dev` runs the first two groups first. The checks take an injected `probe`, so the tests spawn nothing (`doctor-checks.ts`)
  - the port preflight, and the database reset
  - the `CLAUDE.md` and `GEMINI.md` symlinks
  - a rate-limit probe, and the runner for the database-backed API and indexer tests
- `db/` holds these parts:
  - the dump lifecycle: restore (on the first boot, and beside the live database by `db:reseed`, which then swaps it in), `use-dump.sh` (download one dump, and delete the others, on the server), the fallback sample, and the before and after state diffs
  - `diesel-schema.ts`, which writes the Diesel schemas (`crates/corpus`, and the API's accounts) from the dev databases
  - `sql/`: the refresh functions and the sample query

  Compose mounts most of these scripts, or the `dev/` scripts and the `local-db-edit` skill call them. `data/db/MAINTAINERS_GUIDE.md` documents the dump scripts.

- `docs/` exports `docs/architecture/workspace.dsl` with Structurizr, and renders it with PlantUML into `docs/architecture/generated/structurizr/`. `diagrams.ts` pins both images. `diagram-files.ts` holds the rules for names, headers, and stale files. CI does not run `docs:diagrams:check`. Run it after you change `docs/architecture/` or `scripts/docs/`.
- `smoke/` probes a dev or prod stack from outside.
  - A run that starts or reuses its own server sends three searches first. So the warm-up of the search index after a restart does not count against the probes.
  - Every real poem or poet that a probe names comes from `smoke/fixtures.ts`, which the fallback sample is built from. The `llms.txt` link probes use the examples in the API docs, and `fixtures.test.ts` keeps those in the sample.
  - On the stack surface, `observability.ts` also checks the Prometheus and Grafana chain from end to end.
  - On the stack surface, `trips.ts` runs first. It sends each route in `TRIP_BUDGETS` once, finds its request id in the website's nginx log in Loki, and counts its API calls and database queries in Tempo. A route that makes more or fewer than its budget fails. `bun run smoke:stack --suite round-trips` runs only this step.
    - The budgets hold on a fresh stack, in the list's order: a warm-up request fills the locale cache, and the home page fills the cache of the search filter lists.
    - `coverage.test.ts` fails when a web page file has neither a budget nor a reason in `TRIP_EXEMPT`. Add the budget in the same change as the page.
  - Each probe names the exact status it expects: a number, a short list, or `ok` and `not-found`. Where a surface answers differently, `expectOn` names that surface's status, with the reason in the note. The probe's checks describe the usual answer, so they do not run on that surface.
  - `coverage.test.ts` fails when an OpenAPI path, an API route, a web page (and its English twin), an MCP tool, or an nginx server or location has no probe. Add the probe in the same change as the route.
  - A probe with `locale` runs only where `GET /v1/locales` lists that locale, and shows as SKIP elsewhere.
  - A probe with `pathAsIs` goes through `curl --path-as-is`, because `fetch` resolves `..` and `//` before it sends. It checks the status only.
  - `bun run deploy` ends with `bun run smoke:prod`.
- `api/` holds these tools:
  - `conformance.ts` runs Schemathesis in Docker (its image is pinned there, and its settings are in `schemathesis.toml`). It sends the documented examples to every OpenAPI operation. It fails unless each one answers 2xx and matches the spec.
  - `conformance.ts --fuzz` (`bun run api:fuzz`) runs Schemathesis against the dev API only, with the settings in `schemathesis-fuzz.toml`.
    - It runs the examples, coverage, and fuzzing phases, with valid and invalid input, and every check except `ignored_auth` (a key is optional).
    - Invalid input must answer 4xx. Valid input must answer 2xx, or 404 for a slug that does not exist. `/search` may also answer 400, because some filters need `sections=poems`, which OpenAPI cannot express. Every operation that takes a cursor may also answer 400, because a cursor is opaque: a string of the right shape that the API did not give out is refused.
    - The seed is fixed (`--seed=<n>` changes it). The default is 100 examples for each operation, about 30 seconds on the sample. `--max-examples=1000` runs a deeper pass, about 7 minutes.
  - `breaking.ts` (`bun run api:breaking`) compares the committed OpenAPI document with the one at `origin/main` (`--base=<ref>` changes it), through oasdiff in Docker (its image is pinned there). It lists every breaking change and fails if there is one. A deliberate break, or a bound that the API already checked, is fine. Say so in the pull request. It takes a few seconds.
  - `mutants.ts` (`bun run api:mutants`) runs cargo-mutants on the API (`cargo install cargo-mutants --locked`). It changes the code that differs from `origin/main` one small edit at a time (`--base=<ref>`, or `--all` for every line; arguments after `--` go to cargo-mutants, such as `--all -- --file apps/api/src/features/accounts/api_keys/service.rs`), and runs the tests, the database tests too, after each edit. An edit that no test fails on is `MISSED` in `reports/mutants/mutants.out/missed.txt`: add a test, or say why it does not matter. It takes minutes for a small change, and hours with `--all`. `.cargo/mutants.toml` skips the startup code (`main.rs`, `src/bin/`, `serve`, `shutdown_signal`) that no test can reach, stops a test run at 3 times the clean run's time, and builds with the `mutants` profile (no debug info) for faster builds, and copies only the files that git tracks. With `--all` it tests 4 edits at a time: each one builds its own copy first, so a small run stays at one.
  - CI runs only the short fuzz pass, to stay short. Run the deep fuzz pass, `api:breaking`, and `api:mutants` before a pull request that changes the API.
  - `compare.ts` compares two running API builds across every endpoint, byte for byte and by latency. It is for refactors such as #138.
- `corpus/` reads and writes the dev database, and writes reports under `reports/`, which git ignores.
  - The feelings classification: `classify-feelings.ts`. `export` writes the classical verses, `classify` asks DeepSeek about the verse texts that the results file does not hold yet, and `sql` turns the results into one transaction that replaces `feeling_verses`. `docs/feelings.md` ("Running it again") has the steps.
  - The poem translation: `translate-poems.ts` (`bun run corpus:translate`) sends poems to Claude through the Message Batches API, checks each reply (`poem-translation-reply.ts`), and writes the English into the dev database. `judge` scores a sample with Claude Sonnet (`docs/i18n.md`, "Translate poems with Claude"). `translate-poets.ts` (`bun run corpus:translate-poets`) does the same for poet names and nicknames, with Claude Sonnet, and `translate-biographies.ts` (`bun run corpus:translate-biographies`) for poet biographies, over `biography-translation.ts`.
  - The translations publisher: `translations.ts` (`bun run corpus:translations publish <locale>`) checks that a locale covers every row in the dev database, then publishes it (`docs/i18n.md`, "Add content"). `translation-sql.ts` builds the SQL that the translate scripts write with, and the coverage check.
  - `translation-store.ts` is shared by the translate scripts: it opens the batch history file (`.dev/translation-jobs.sqlite`) in a scope, reads and writes the dev database, calls Claude, and collects a batch's results.
  - The word list: `list-words.ts` (`bun run corpus:list-words`), over `word-bases.ts` and `word-load.ts`. It counts the words of the verses of poems that are not hidden (`count_verse_words()`), joins each prefixed form to its base word, keeps the words with 3 uses or more, and writes `reports/corpus/words/words.sql`. That file replaces `words` and runs `refresh_word_endings()` (`docs/domain.md`, "Word ending").
  - The meter report: `evaluate-meters.ts` (`bun run corpus:evaluate-meters --mode classical|free-verse|nabati|muwashshah`), over `meter-export.ts`. It exports the poems of the mode as JSON Lines to `reports/corpus/meters/<mode>.jsonl`, and runs `prosody-eval` (`crates/prosody/AGENTS.md`), which writes its report to `reports/corpus/meters/<mode>/`. The classical run takes about 9 minutes.
  - The derived meters: `derive-meters.ts` (`bun run corpus:derive-meters`), over `meter-derive.ts`. It reads, never writes, the dev database, and lists in `reports/corpus/meters/derived.tsv` the unknown-meter poems whose meter follows from the data: a variant takes its primary's meter, and a poem that shares a verse with known poems of one meter takes that meter.
  - The promotion of a new primary variant: `promote-variant.ts` (`bun run corpus:promote-variant`), over `variant-promotion.ts`. It turns a transcription (JSON, kept out of git) into one transaction. The transaction moves each primary's old text to a new variant, and writes the new text and its `variant_source` into the primary.
- `lib/` holds the shared helpers:
  - `run-script.ts` (the entry point runner), `command.ts` (spawning), `errors.ts` (the shared tagged errors), `json.ts` (JSON decoding), `cli.ts` (shared flags), `paint.ts` (terminal colours), and `dev-db.ts` (queries against the dev database)
  - the repo root, file walking, the list of tracked files, the runner for external linters, the generated file writer, and the cargo binary runner
  - the shell helpers: the remote and VPS helpers, the rollout, and the tag of the database container
