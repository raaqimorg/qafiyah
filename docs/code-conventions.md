# Code Conventions

These conventions apply to every language in the repo. For rules that apply to one language only, see `docs/typescript-conventions.md` and `docs/rust-conventions.md`.

## Architecture

- Keep the core pure and put mutations at the edges. Pass dependencies as arguments; use no globals or singletons. Compute derived values instead of storing them.
- Add an abstraction only when the code repeats three times, is hard to test, allows invalid states, or makes immutable updates painful. Delete dead code.
- Validate input where it enters, trust the types after that, and fail loudly at boundaries. Dependencies point inward.
- Put one concern in each file, and keep it next to its only user until two or more places share it. TypeScript and Rust draw the file boundary differently; see their conventions.
- Design an interface for its caller, and hide the internals. Prefer push (events, callbacks) to pull.

## Naming

- A name shows intent and uses the domain vocabulary. Use the same name on both sides of a boundary. If an abstraction is hard to name, do not add it.
- Booleans start with `is`, `has`, or `can`. Functions are a verb and a noun. React handlers start with `handle`, and their props with `on`.
- Use only these abbreviations: `req`, `res`, `id`, framework idioms (`ref`, `props`, `ctx`), `ok` and `err`, and `i` for a loop.
- Use the names in `docs/domain.md` ("Vocabulary"). One concept has one name in every app, table, route, field, file, and doc. Do not keep a name only because it exists.
- Name a type for its shape, with one suffix for each shape:
  - `Poem`: the full entity.
  - `PoemSummary`: one item of a list.
  - `PoemRef`: a reference with the title or name, the slug, and only what a reader needs to show it (`PoetRef` adds `hasAvatar` and `isAnonymous`).
  - `PoemRow`: a database row, in a repository.
  - `PoemSearchResult`: one match of a search.
  - Do not use `Record`, `Link`, `NavRef`, `Brief`, `Detail`, `Listing`, `Hit`, `Item`, `Data`, or `Info`.
- Use the verb that matches what a function does:
  - A repository has `find_by_<field>` (returns `Option`), `list`, `count`, `create`, `update`, `upsert`, and `delete`.
  - A service has `get_<entity>`, where a missing entity is an error, `find_<entity>`, which returns `Option` (`find_poem_by_slug`), and `list_<entities>`.
  - A handler has `list` and `get`, which match the OpenAPI ids (`poems.list`, `poems.get`).
  - A function that writes never has `get`, `find`, or `lookup` in its name.
- Put the unit or kind in a number's name: `_count`, `_at`, `_seconds`, `_milliseconds`, `_bytes`. A collection is plural. A map is `<values>_by_<key>`.
- Give each feature a folder with `handlers`, `service`, `repository`, and `types`. Code that several features use goes in a folder named for what it holds (`http/`, `observability/`). Do not make `utils`, `helpers`, `common`, `shared`, `misc`, or a catch-all `constants` or `lib`. A file is never named for a language (`js.rs`).
- File names: Rust `snake_case.rs`. TypeScript, React, and Astro files `kebab-case` (`poem-display.tsx`, `nav.astro`). Component names `PascalCase`.
- The case of a name follows the place it lives. One concept keeps one word in every case (`poem_count`, `poemCount`, `POEM_COUNT`):

  | Place                                            | Case                   | Example                                             |
  | ------------------------------------------------ | ---------------------- | --------------------------------------------------- |
  | Rust functions, variables, fields, modules       | `snake_case`           | `find_poem_by_slug`, `poem_count`                   |
  | Rust and TypeScript types, enum variants         | `PascalCase`           | `PoemSummary`, `Taxonomy::Meter`                    |
  | Constants, env vars, error codes                 | `SCREAMING_SNAKE_CASE` | `MAX_ACTIVE_API_KEYS_PER_USER`, `TOO_MANY_API_KEYS` |
  | TypeScript functions, variables, fields          | `camelCase`            | `findPoemSlugPage`                                  |
  | JSON on the wire: API and MCP params and results | `camelCase`            | `poemCount`, `nextCursor`, `?userId=`               |
  | URL paths                                        | `kebab-case`           | `/v1/word-endings`                                  |
  | MCP tool names                                   | `snake_case`           | `list_poems`, `get_random_poem`                     |
  | Postgres tables, columns, functions              | `snake_case`           | `poem_former_slugs`, `meter_id`                     |
  | Postgres indexes                                 | `idx_<table>_<column>` | `idx_poems_variant_of_id`                           |
  | Log fields, metric names and labels              | `snake_case`           | `duration_milliseconds`, `mcp_tool_calls_total`     |
  | Search index fields and stored document keys     | `snake_case`           | `poet_poem_count`                                   |
  | Cookies                                          | `qafiyah_<snake_case>` | `qafiyah_session`, `qafiyah_signed_in`              |
  | Browser storage keys                             | `qafiyah:<kebab-case>` | `qafiyah:settings`, `qafiyah:current-user`          |
  | Analytics events and properties                  | `snake_case`           | `search_completed`, `poem_result_count`             |

## Errors

- Fallible logic returns `Result<T, E>` (`neverthrow` in the website, `thiserror` in Rust). Use `throw` or `panic!` only for the unexpected.
- Scripts in `scripts/` use Effect instead (`docs/exceptions.md`, "Scripts run on Effect"). A pure function returns Effect's `Result`, and the rest returns an `Effect` with a typed error. `scripts/AGENTS.md` has the rules.

## Generated files

- A script that produces a file from another source of truth writes it under a `generated/` directory, never next to hand-written source. The website uses `apps/web/src/lib/generated/`, and the API crate uses `apps/api/generated/`.
- Each kind of generated file gets its own subdirectory, named for its source: `generated/openapi/`, `generated/well-known/`, `generated/diesel/`. Never put a file directly in `generated/`, because that makes the same flat dumping ground one level down.
- Keep the `.gen.<ext>` suffix, so a generated file is clear even outside its folder. A file format with no comments, such as a committed JSON file, is the exception: its commit message and its generator document it instead.
- The generating script holds the exact output path as a constant. To move a generated file, change that constant and any header text that contains the old path, then run the generator again. Do not edit the moved file by hand.

## Comments

- Code has no comments. Names, types, tests named as full sentences, and the nearest `AGENTS.md` carry the intent. A module's non-obvious "why" goes in `docs/exceptions.md`, not in a doc comment. Do not use `//!` or JSDoc, and use `///` only as the next point allows.
- One kind of doc comment is allowed: `///` on the fields of the API's public types. These are the response types in the `types.rs` and `handlers.rs` of each feature folder in `apps/api/src/`, the response wrappers in `apps/api/src/http/response.rs`, and `ProblemDetails` in `apps/api/src/http/error.rs`. They are also the request parameter structs (`#[derive(utoipa::IntoParams)]`) in those `types.rs` and `handlers.rs` files and in `apps/api/src/http/pagination.rs`. utoipa has no other way to describe a field, so these lines are the published API documentation, not notes about the code. They say what the field means to a caller and follow the "Writing" rules below. They also change the committed OpenAPI document, so the drift test catches every change.
- Code may have two other kinds of comment, each on one line. The first is a lint directive (`// oxlint-disable-next-line ...`) with its reason on the same line. The second is a "why" that names a constraint outside the code, such as a query planner rule, a Postgres restriction, or a runtime quirk. Use it only when a reader cannot find that constraint in the names, tests, or docs. If it needs a second line, it is documentation and goes in `AGENTS.md`.
- Configuration that has no types or tests to carry intent may have short comments on directives that are not obvious. This applies to `nginx*.conf`, `docker-entrypoint.sh`, the Compose files, Dockerfiles, and shell scripts. Prefer a one-line header that points to the doc that explains the file. A comment that describes a plan or a past state is a bug: fix it when the code changes.
- Generated files keep their generator header.

## Writing

These rules apply to docs, `AGENTS.md` files, issues, pull requests, commit messages, and the `///` field descriptions. They go about 80% of the way to [ASD-STE100](https://www.asd-ste100.org) (Simplified Technical English), not the full specification. Many readers of this repo read Arabic first and English second.

- Write an instruction in 20 words or fewer, and a description in 25 words or fewer.
- Put one instruction in each sentence, and write it as a command: "Run `bun run dev`."
- Use the active voice.
- Use one word for one meaning, and use the same word every time. The terms in `docs/domain.md` are the names for the domain.
- Keep one topic in each paragraph, and use six sentences or fewer.
- Do not use em-dashes. Use a period, a comma, or parentheses.
