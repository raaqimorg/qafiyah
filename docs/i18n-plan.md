# Plan: multi-language foundation for Qafiyah (all public entities)

Superseded for the API shape: the `/v1/translations` routes are gone, and every read route takes an optional `locale` instead (`docs/i18n.md`).

This is the plan that the `feat/i18n-foundation` branch was built from, written against `v33` at `ea18d8f`. It is a design from reading the code and read-only queries on the dev DB (dump 0050). Where the built code differs, `docs/i18n.md` and the code are the reference. Paths are relative to the repo root.

## 1. Outcome in brief

- Arabic stays the default locale with no prefix. With empty translation tables every Arabic page, API response, and sitemap file is byte-identical to today.
- Other locales live under `/{locale}/...` (for example `/en/poems/abcd`). A locale page exists only when its translation rows exist; otherwise it is a 404.
- Twelve empty tables hold translations for poems, verses, poets, eras, meters, rhymes, themes, collections, poem types, feelings, word endings, and word glosses.
- The API gets 17 new read operations under `/v1/translations/...`. No existing operation, handler, or query changes.
- Adding a locale later is a `config.ts` entry, one message catalog file, and data rows.
- Prod gets the tables at the next `bun run db:reseed` (v33 already needs one for word endings). Nothing in this plan deploys.

## 2. Current architecture that matters

| Piece                                                                                | Where                                                                                                                        | Why it matters                                                                         |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Astro 7 SSR, node standalone, `trailingSlash: 'never'`, no `i18n` block              | `apps/web/astro.config.mjs`                                                                                                  | Routes are file-based SSR; locale pages must be gated by data at request time          |
| `<html lang={SITE_LANGUAGE} dir="rtl">`                                              | `apps/web/src/layouts/layout.astro:30-33`                                                                                    | lang and dir are fixed to Arabic                                                       |
| Canonical, self `hreflang="ar"`, `og:locale ar_AR`, JSON-LD                          | `apps/web/src/components/layout/seo.astro:89-90, 96, 132`                                                                    | The head has no x-default and no alternates today                                      |
| URL helpers, one spelling per page (`isCanonical` + 301)                             | `apps/web/src/lib/urls.ts:12, 56-58, 72-92`                                                                                  | Locale URLs must reuse these helpers                                                   |
| Poem page and SEO builder                                                            | `apps/web/src/pages/poems/[slug].astro`, `apps/web/src/lib/seo/poem-page.ts`, `apps/web/src/lib/seo/json-ld/poem-article.ts` | CreativeWork node id is `<url>#creativework`; recensions canonicalize to the primary   |
| Tolerant secondary lookup precedent                                                  | `apps/web/src/pages/poets/[slug].astro:46-71`                                                                                | Pattern for a call that must not break the page                                        |
| Poets index with `era` filter, filtered pages are noindex                            | `apps/web/src/pages/poets/index.astro:17-37, 72`                                                                             | Eras have no page of their own                                                         |
| Taxonomy pages share one loader                                                      | `apps/web/src/lib/seo/taxonomy-pages.ts`, `taxonomy-copy.ts`                                                                 | One place to hook Arabic alternates for 4 sections                                     |
| Word ending headings are code templates                                              | `apps/web/src/lib/seo/word-endings-page.ts`                                                                                  | No per-ending text exists in Arabic; the translation row is what gates a locale page   |
| Sitemap index and helpers                                                            | `apps/web/src/pages/sitemap-index.xml.ts:9-21`, `apps/web/src/lib/server/sitemap.ts:48-64`                                   | `urlsetXml` adds a namespace only when an entry needs it                               |
| nginx HTML cache key keeps the query only for listed paths                           | `apps/web/nginx.conf:66-71`                                                                                                  | Locale listing pages that read `cursor` need patterns here                             |
| API route registration                                                               | `apps/api/src/lib.rs:58-85`                                                                                                  | New operations are added here only                                                     |
| Detail routes reject unknown query params (`SafeQuery<NoParams>`)                    | `apps/api/src/routes/poems.rs:201-243`                                                                                       | `?locale=` on existing operations is a 400 today, so a new param would change behavior |
| API DB layer is Diesel DSL only (no `sql_query`)                                     | `apps/api/src/db/*.rs`                                                                                                       | New queries must fit the DSL; aggregate in Rust where needed                           |
| Corpus schema has no migrations; restore applies idempotent SQL                      | `scripts/db/init.sh:40-93`, `scripts/db/sql/*.sql`                                                                           | The only standard way to add corpus tables                                             |
| Read-only role gets `SELECT ON ALL TABLES` at restore                                | `scripts/db/init.sh:97-121`                                                                                                  | New tables are readable by the API with no extra grant                                 |
| Diesel schema generated from a table list                                            | `scripts/db/diesel-schema.ts:5-33`                                                                                           | New tables must be added to `CORPUS_TABLES`                                            |
| `word_ending_slugs` is permanent; `word_endings` and `word_ending_words` are rebuilt | `scripts/db/sql/word-endings.sql:7-10, 63-120`                                                                               | Translation FK must point at `word_ending_slugs`                                       |
| Feelings are seeded by restore SQL and carry an English `wheel_term`                 | `scripts/db/sql/feelings.sql:1-8, 22+`                                                                                       | A ready English source for the owner later                                             |
| Conformance accepts only 2xx for documented examples                                 | `scripts/api/schemathesis.toml:9-10`                                                                                         | Detail operations on empty tables answer 404                                           |
| DB tests connect with the read-only role                                             | `scripts/dev/service-urls.ts:10-28`, `scripts/dev/db-test.ts:22-28`                                                          | Fixture rows need an owner connection                                                  |
| Popularity counts only `^/poems/([A-Za-z]{4})/?$`                                    | `scripts/corpus/popularity-load.ts:16`                                                                                       | Locale views never count toward Arabic popularity                                      |

Dev DB facts (read-only queries): 17,341 poets (11 have `name_en`), eras 12, meters 44, rhymes 36, themes 10, collections 1, poem types 3, feelings 129, word endings 10,316, words 292,622. No slug equals a locale code. No translation tables exist.

## 3. Decisions

| Topic                                                           | Decision                                                                                                                                                                                       | Reason                                                                                                                                                                                                       |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| URL scheme                                                      | `/{locale}/<same path as Arabic>`; Arabic has no prefix; `/ar/...` is a 404                                                                                                                    | Standard subdirectory scheme; no duplicate Arabic URLs                                                                                                                                                       |
| Web routing                                                     | A `[locale]` route folder (`apps/web/src/pages/[locale]/...`), validated against config. Not Astro's `i18n` config                                                                             | Astro's built-in strategy post-processes every response and 404s paths that contain an `ar` segment, and it expects per-locale folders; these pages are gated by DB rows at request time. Flag in exceptions |
| Locale config                                                   | Root `config.ts`: `DEFAULT_LOCALE = 'ar'` and `LOCALES` map (`dir`, `ogLocale`, `htmlLang`) with `ar` and `en`                                                                                 | One shared place; the web reads it                                                                                                                                                                           |
| API and locales                                                 | The API is locale-agnostic: it validates the locale by format and answers from data                                                                                                            | No Rust mirror of the locale list; adding a locale needs no API change                                                                                                                                       |
| DB shape                                                        | One table per entity keyed `(entity id, locale)` with a real FK; six identical term tables                                                                                                     | Plain Postgres; a single polymorphic table cannot have FKs                                                                                                                                                   |
| DB delivery                                                     | New idempotent `scripts/db/sql/translations.sql` applied by `init.sh`; tables empty                                                                                                            | The repo's established pattern (documented exception "Restores apply schema SQL instead of migrations"); reaches prod at the next reseed                                                                     |
| API shape                                                       | New operations only, under `/v1/translations/...`, tag `translations`                                                                                                                          | Existing responses stay byte-identical by construction                                                                                                                                                       |
| MCP                                                             | Unchanged                                                                                                                                                                                      | Not needed for the foundation                                                                                                                                                                                |
| Message catalogs                                                | Typed TS objects per non-default locale (`en.ts`), plain functions plus `Intl.PluralRules` and `Intl.NumberFormat`; no i18n library                                                            | Small surface; compile error when a locale lacks a key                                                                                                                                                       |
| Arabic UI strings                                               | Stay inline where they are; no refactor onto catalogs in this stage                                                                                                                            | Rule 1; moving them is a separate, separately tested change. Flag in exceptions                                                                                                                              |
| Layout                                                          | New `locale-layout.astro` for non-default locales; shares `seo.astro` through additive props with Arabic defaults                                                                              | Arabic layout file is not touched                                                                                                                                                                            |
| Arabic pages                                                    | One extra tolerant API call for alternates; output changes only when a translation exists (hreflang set, `og:locale:alternate`, `workTranslation`). No visible change ever                     | Reciprocal hreflang needs it; failure renders exactly today's page                                                                                                                                           |
| Sitemaps                                                        | Arabic sitemap files never change. The index adds `/sitemap/{locale}/...` files only when that locale has pages; those entries carry `xhtml:link` alternates with x-default pointing at Arabic | Arabic reciprocity is carried by the HTML head                                                                                                                                                               |
| Search                                                          | No search on locale pages; no translation table is read by search-indexer                                                                                                                      | Rule 3                                                                                                                                                                                                       |
| Word endings                                                    | Localize the existing Arabic ending pages; Arabic words kept; optional gloss. Never generate English-word ending pages from translated verses                                                  | Fixed by the owner: such pages would be thin, machine-built, and have no counterpart in the original corpus, which is a search-quality risk                                                                  |
| robots.txt, llms.txt                                            | Unchanged in this stage                                                                                                                                                                        | No locale content yet; update the "Site language is Arabic." line when the first locale ships                                                                                                                |
| nginx                                                           | Add two locale patterns to the cache-key map                                                                                                                                                   | Otherwise all cursor pages of a locale listing share one cache entry                                                                                                                                         |
| Edge gateway, Cloudflare                                        | No change                                                                                                                                                                                      | Rules are path-generic; the Cloudflare cache key already includes the query                                                                                                                                  |
| Analytics                                                       | No change                                                                                                                                                                                      | PostHog views carry the `/en/` path; the popularity regex is anchored                                                                                                                                        |
| Static pages (about, privacy, developers, sponsorship, account) | Not localized in this stage                                                                                                                                                                    | They are not corpus entities; later they become catalog pages                                                                                                                                                |

## 4. Entities: tables, existence rules, routes

### 4.1 Table design (all in `scripts/db/sql/translations.sql`, all `CREATE TABLE IF NOT EXISTS`)

Shared column: `locale text NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})?$' AND locale <> 'ar')`. The locale value is the URL segment.

| Table                                                                                                                                     | Columns                                                                                                                                            | Keys                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `poet_translations`                                                                                                                       | `poet_id integer NOT NULL`, `locale`, `name text NOT NULL CHECK (name <> '')`, `nickname text`, `bio text`                                         | PK `(poet_id, locale)`; FK `poet_id -> poets(id) ON DELETE RESTRICT`; index `(locale, poet_id)`                                                                                                  |
| `poem_translations`                                                                                                                       | `poem_id integer NOT NULL`, `locale`, `title text NOT NULL CHECK (title <> '')`, `translator text`, `source text`                                  | PK `(poem_id, locale)`; FK `poem_id -> poems(id) ON DELETE RESTRICT`; index `(locale, poem_id)`                                                                                                  |
| `poem_translation_verses`                                                                                                                 | `poem_id integer NOT NULL`, `locale`, `position integer NOT NULL`, `content text NOT NULL CHECK (content <> '')`                                   | PK `(poem_id, locale, position)`; FK `(poem_id, locale) -> poem_translations ON DELETE CASCADE`; FK `(poem_id, position) -> poem_verses(poem_id, position) ON UPDATE CASCADE ON DELETE RESTRICT` |
| `era_translations`, `meter_translations`, `rhyme_translations`, `theme_translations`, `collection_translations`, `poem_type_translations` | `<entity>_id` (same type as the referenced `id`; `poem_types.id` is bigint), `locale`, `name text NOT NULL CHECK (name <> '')`, `description text` | PK `(<entity>_id, locale)`; FK to the entity `ON DELETE RESTRICT`                                                                                                                                |
| `feeling_translations`                                                                                                                    | `feeling_id integer NOT NULL`, `locale`, `name text NOT NULL`, `description text`                                                                  | PK `(feeling_id, locale)`; FK `-> feelings(id) ON DELETE RESTRICT`                                                                                                                               |
| `word_ending_translations`                                                                                                                | `ending text NOT NULL`, `locale`, `label text` (optional romanized form, for example "-an"), `description text NOT NULL CHECK (description <> '')` | PK `(ending, locale)`; FK `ending -> word_ending_slugs(ending) ON DELETE RESTRICT`                                                                                                               |
| `word_glosses`                                                                                                                            | `word text NOT NULL`, `locale`, `gloss text NOT NULL CHECK (gloss <> '')`                                                                          | PK `(word, locale)`; no FK (the `words` table is refilled by the offline job)                                                                                                                    |

Notes:

- Verse rows are aligned to the Arabic verse by `position`. This is what lets feeling pages show translated verses, and later a side-by-side view. `content` uses `*` between hemistichs like `verses.content`, so `parse_poem_rows` is reused; a line without `*` is one part.
- One translation per (entity, locale). `translator` NULL means the site's own translation. `source` holds the citation or licence note. Only translations the owner may redistribute belong here.
- `RESTRICT` makes `merge_poem()` and `merge_poet()` fail loudly on a translated row instead of dropping a translation silently.
- No draft or status column: a row that exists is published.
- `poets.name_en` (11 rows) is left alone.
- `translations.sql` must run in `init.sh` after `feelings.sql` and `word-endings.sql` (FK targets) and before the grant block.

### 4.2 When a locale page exists

| Page                                                  | Exists when                                                                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/{locale}/poems/{slug}`                              | `poem_translations` row; poem not hidden; poem is a primary (`recension_of_id IS NULL`); at least one verse row; the poet has a row in the same locale |
| `/{locale}/poets/{slug}`                              | `poet_translations` row; poet not hidden; and (bio is set or at least one translated poem exists)                                                      |
| `/{locale}/poets`                                     | at least one poet page exists. Supports `cursor` and `era` (eras with a translation only; filtered pages are noindex, as in Arabic). No `q`            |
| `/{locale}/{meters,rhymes,themes,collections}/{slug}` | term translation row and at least one translated poem under the term                                                                                   |
| `/{locale}/{meters,rhymes,themes,collections}`        | at least one term page exists in that section                                                                                                          |
| Eras, poem types                                      | No page in Arabic either. Translated names appear as labels on poem and poet pages; eras also as the `era` filter on `/{locale}/poets`                 |
| `/{locale}/feelings/{slug}`                           | `feeling_translations` row and at least one translated verse in the feeling's branch                                                                   |
| `/{locale}/feelings`                                  | at least one feeling page exists (plain nested list, no wheel SVG in this stage)                                                                       |
| `/{locale}/words/{slug}`                              | `word_ending_translations` row and the ending is present in `word_endings`                                                                             |
| `/{locale}/words`                                     | at least one ending page exists; lists translated one-letter endings                                                                                   |
| `/{locale}`                                           | at least one translated poem exists                                                                                                                    |

Rules shared by all: listing pages list only translated items, with counts of translated items. A term label on a locale page is omitted when the term has no translation in that locale (no Arabic fallback text). Unknown or unconfigured locale, including `ar`, is a 404 with no API call.

### 4.3 Sitemap and hreflang per entity

- Locale sitemaps mirror the Arabic split: `/sitemap/{locale}/root.xml`, `/sitemap/{locale}/poems/{n}.xml`, `/sitemap/{locale}/poets.xml`, `/sitemap/{locale}/taxonomies.xml` (terms and feelings), `/sitemap/{locale}/words.xml`. The index lists a file only when its count from `GET /v1/translations` is above zero.
- Every locale sitemap entry has `xhtml:link` alternates: `ar`, each locale where the page exists (including itself), and `x-default` pointing at the Arabic URL.
- HTML head on a locale page: self canonical; alternates `ar`, every locale where the page exists, `x-default` -> Arabic; `og:locale` from config; `og:locale:alternate` for the others.
- HTML head on an Arabic page with translations: the same full set. Without translations: today's single self `hreflang="ar"` line and nothing else.
- Paginated pages: cross-locale alternates on the first page only. Filtered pages get none.

## 5. API design

All under tag `translations`. `{locale}` is validated by the format above (400 otherwise). Every operation uses the existing `SafeQuery` types, cursors, envelopes, `LookupErrors`, and `ListErrors`.

1. `GET /v1/translations`: locales present in data with counts `{ locale, counts: { poems, poets, meters, rhymes, themes, collections, feelings, wordEndings } }`. Empty array on empty tables.
2. `GET /v1/translations/alternates/{kind}/{slug}`: `{ locales: [] }` for one Arabic entity. `kind` is one of `poems, poets, meters, rhymes, themes, collections, feelings, word-endings`. 404 when the entity does not exist.
3. `GET /v1/translations/{locale}/poems` (cursor; filters `poet`, `meter`, `rhyme`, `theme`, `collection`, mirroring how `apps/api/src/db/poems.rs` filters today).
4. `GET /v1/translations/{locale}/poems/slugs` (cursor, 45,000 per page; each item `{ slug, locales }`).
5. `GET /v1/translations/{locale}/poems/{slug}`: `locale, slug, title, verses (position + parts), verseCount, originalVerseCount, translator?, source?, poet { slug, name }, era?, meter?, theme?, rhyme?, poemType? ({ slug, name }, omitted when untranslated), original { title, poetName }, locales`.
6. `GET /v1/translations/{locale}/poets` (cursor, `era`).
7. `GET /v1/translations/{locale}/poets/slugs`.
8. `GET /v1/translations/{locale}/poets/{slug}`: `name, nickname?, bio?, era?, poemsCount, original { name }, locales`.
9. `GET /v1/translations/{locale}/terms/{kind}`: `kind` is one of `eras, meters, rhymes, themes, collections, poem-types`; items `{ slug, name, description?, poemsCount, locales }`.
10. `GET /v1/translations/{locale}/terms/{kind}/{slug}`.
11. `GET /v1/translations/{locale}/feelings`: `{ slug, name, description?, parentSlug?, verseCount, locales }`.
12. `GET /v1/translations/{locale}/feelings/{slug}`.
13. `GET /v1/translations/{locale}/feelings/{slug}/verses` (cursor): translated verse parts, position, poem and poet refs with translated names. Source is `feeling_branch_verses` joined to `poem_translation_verses` on `(poem_id, position)`.
14. `GET /v1/translations/{locale}/word-endings`: translated one-letter endings.
15. `GET /v1/translations/{locale}/word-endings/slugs`.
16. `GET /v1/translations/{locale}/word-endings/{slug}`: `ending, slug, label?, description, wordsCount, shorter, longer (translated only), locales`.
17. `GET /v1/translations/{locale}/word-endings/{slug}/words` (cursor): `word, uses, finalUses, gloss?`.

Implementation notes:

- `locales` on an item means every non-default locale in which that page exists under the rules in 4.2. With the DSL-only DB layer, load the page of ids for the requested locale, then load the visible `(id, locale)` pairs for those ids and group in Rust.
- Counts are computed live (no stats tables in this stage). Pages are cached for a day, and the tables start empty. Add stats tables later only if volume needs them.
- The static segment `alternates` cannot collide with a locale because it fails the locale format.
- New `Resource` variants in `apps/api/src/error.rs` for 404 details; any new span field must be declared in `log.rs`.
- Conformance: detail operations answer 404 on empty tables, so `scripts/api/schemathesis.toml` needs an `[[operations]]` block scoped to the translations tag or path prefix with `expected-statuses = ["2xx", "404"]` (check the filter key name against the installed Schemathesis version). Every cursor-taking list operation must also be listed in `scripts/api/schemathesis-fuzz.toml` with 400 allowed.
- Do not add `]({BASE}/...)` links for these endpoints to `well-known/llms.api.md`: smoke probes those links with `expectSomeResults` and the data is empty. A prose mention without a link is fine.

## 6. Web design

New files under `apps/web/src/`:

- `lib/i18n/locales.ts`: `Locale`, `TranslatedLocale`, `TRANSLATED_LOCALES`, `resolveLocale(param)` (exact, case-sensitive match; returns null for `ar` and unknown values), `localeMeta(locale)`.
- `lib/i18n/messages/types.ts` (the `Messages` type), `messages/en.ts`, `messages/index.ts` (`Record<TranslatedLocale, Messages>`, so a config locale without a catalog fails `bun run types`).
- `lib/i18n/urls.ts`: `localePath(locale, path)` wrapping the existing helpers in `lib/urls.ts`.
- `lib/i18n/alternates.ts`: builds the `{ hreflang, href }` list (ar, locales, x-default).
- `lib/server/translations.ts`: typed reads with `getOrNull`/`unwrap`, plus the tolerant `arabicAlternates(kind, slug)` and `translationCounts()` (on failure: `reportError`, return empty, page renders as today).
- `lib/seo/locale/*.ts`: view builders per page type (title, description, crumbs, JSON-LD) taking `messages`.
- `layouts/locale-layout.astro`: `<html lang={htmlLang} dir={dir}>`, shared `seo.astro`, minimal static header (site name, links to the sections that exist in this locale, a link to the Arabic site with `lang="ar" hreflang="ar"`), minimal footer, no React island. Arabic text inside locale pages (original titles, ending words) is wrapped with `lang="ar" dir="rtl"`. Use logical CSS properties so a future RTL locale works.
- `pages/[locale]/index.astro`, `poems/[slug].astro`, `poets/index.astro`, `poets/[slug].astro`, `{meters,rhymes,themes,collections}/index.astro` and `[slug].astro` (thin wrappers over one shared builder, like the Arabic ones), `feelings/index.astro`, `feelings/[slug].astro`, `words/index.astro`, `words/[slug].astro`.
- `pages/sitemap/[locale]/root.xml.ts`, `poems/[page].xml.ts`, `poets.xml.ts`, `taxonomies.xml.ts`, `words.xml.ts`.

Changed files:

- `components/layout/seo.astro`: additive props `locale` (default `DEFAULT_LOCALE`), `alternates` (default: today's single self line), `ogLocaleAlternates` (default none).
- `lib/seo/json-ld/poem-article.ts` and its schema: optional `workTranslation`, `translationOfWork`, `translator`; `inLanguage` passed in.
- `lib/server/sitemap.ts`: `SitemapEntry` gains optional `alternates`; the xhtml namespace is emitted only when an entry has alternates.
- `pages/sitemap-index.xml.ts`: append locale sitemap paths from `translationCounts()`; unchanged bytes when it is empty or fails.
- Arabic pages (home, poem, poets index, poet, taxonomy loaders in `lib/seo/taxonomy-pages.ts`, feelings index and detail, words index and detail): one parallel `arabicAlternates` or `translationCounts` call, passed to the layout. Skipped when `TRANSLATED_LOCALES` is empty; skipped on later pages and filtered pages.
- `apps/web/nginx.conf` map at lines 66-71, two new lines:
  - `~^/[a-z]{2,3}(-[a-z0-9]{2,8})?/(collections|feelings|meters|rhymes|themes|words)/[^/]+$ $is_args$args;`
  - `~^/[a-z]{2,3}(-[a-z0-9]{2,8})?/poets(/[^/]+)?$ $is_args$args;`

Page behavior:

- Every locale page starts with `resolveLocale`; null means `Astro.rewrite('/404')`. A null API answer also rewrites to `/404` (status 404, `CACHE_NONE`), so a page appears as soon as its rows exist.
- Same canonicalization as Arabic: `isCanonical` + 301, `reachedFirstPage` 301, `CACHE_HTML` on success.
- Translated poem page: static Astro, title, translated poet name linking to the locale poet page, term labels (linked where a locale page exists), verses, translator and source credit, an "excerpt" note from the catalog when `verseCount < originalVerseCount`, and a clear link "Read the original Arabic poem" to `/poems/{slug}` showing the Arabic title.
- Word ending page: catalog heading with the Arabic ending and optional `label`, the translated `description`, the Arabic words (each linking to the Arabic search `/?q=...` with `rel="nofollow"` and `hreflang="ar"`, as today) with the gloss beside it when present, and translated shorter and longer endings.
- JSON-LD: poem `CreativeWork` with `inLanguage`, `translationOfWork: { '@id': '<arabic url>#creativework' }`, optional `translator`; Arabic poem gains `workTranslation` only when translations exist; poet `Person` with translated `name` and Arabic `alternateName`; listing pages `CollectionPage` with `inLanguage`; localized `BreadcrumbList`.

## 7. Task-by-task plan

Process rules for the executor: open an issue first and link it (a large change needs the `✅ accepted` label from the owner; an agent message is not that approval). PR goes into the open version branch, not `main`. Commit message is a subject line only, at most 200 characters, no body, no attribution line (repo rule). Never `--no-verify`. No code comments. No em-dashes. Do not deploy, reseed, or reindex. `smoke:dev` and `api:conformance` use fixed ports 4321 and 8787. Check that they are free before running and do not stop programs you did not start.

One point needs the coordinator's call before T2: the running dev DB (`qafiyah-dev-db-0050`) must have the new tables for `bun run db:schema` and `bun run rust:test:db`. `bun run db:reset` is the canonical path and proves the `init.sh` wiring, but it runs `compose down -v` on containers the executor did not start. The lighter path is to apply the idempotent `translations.sql` to the local dev DB with the owner role, following `.claude/skills/local-db-edit/SKILL.md` (local only, never a production host). CI restores a dump through `init.sh`, so the wiring is proven there either way.

**T0. Pin Arabic output before any change.**
Files: extend `apps/web/src/layouts/layout.test.ts`, `apps/web/src/pages/poems/[slug].test.ts`, `apps/web/src/pages/sitemap-index.xml.test.ts`.
Tests: explicit assertions on the Arabic head (exactly one `rel="alternate"` with `hreflang="ar"`, no `x-default`, `og:locale` is `ar_AR`, no `og:locale:alternate`, `lang="ar" dir="rtl"`, JSON-LD has no `workTranslation`), and on the exact sitemap index body. These tests are not edited again in later tasks.
Verify: `bun run test`.

**T1. Locale config and i18n helpers.**
Files: `config.ts`; new `lib/i18n/locales.ts`, `messages/types.ts`, `messages/en.ts`, `messages/index.ts`, `urls.ts`, `alternates.ts` with tests beside each.
Tests: `resolveLocale` rejects `ar`, `EN`, `xx`, empty; every `LOCALES` key matches the SQL locale format; `localePath('en', '/')` is `/en`; alternates list has `x-default` pointing at the Arabic URL.
Verify: `bun run types`, `bun run test`, `bun run check:constants`, `bun run knip`.

**T2. Database tables.**
Files: new `scripts/db/sql/translations.sql`; `scripts/db/init.sh` (one step after the word-endings step at lines 83-85); `scripts/db/diesel-schema.ts` (12 names in `CORPUS_TABLES`); regenerated `crates/corpus/generated/diesel/corpus.gen.rs`.
Verify: `bun run check:sql`, `bun run check:shell`, `bun run db:schema`, `bun run db:schema:check`. Confirm search-indexer builds unchanged: `bun run rust:test`.

**T3. API: locales, alternates, poems, poets (operations 1 to 8).**
Files: new `apps/api/src/{contract,domain,db,routes}/translations/` modules (follow `word_endings.rs` in each layer as the template, and `docs/rust-conventions.md` for module layout); `apps/api/src/state.rs`, `lib.rs`, `params.rs` (a `LocaleCode` path type), `error.rs`, `openapi.rs` (tag); new `apps/api/src/http_tests/translations.rs` with in-memory fakes; `apps/api/tests/db/translations.rs`; `scripts/dev/service-urls.ts` and `db-test.ts` (new `QAFIYAH_TEST_DATABASE_ADMIN_URL`, owner role); regenerated `apps/api/generated/openapi/openapi.json` and web OpenAPI types; `scripts/api/schemathesis.toml`, `schemathesis-fuzz.toml`.
Tests:

- http: bad locale format is 400; unknown query param is 400; unknown slug is 404 with problem details; envelope shapes; cursor round trip.
- db (fixtures use the reserved locale `zz`, inserted through the admin URL, removed by a guard on start and on drop; `zz` is never in web config, so a leaked fixture is invisible): empty tables give `[]` and 404; hidden poem, recension, poem without verse rows, and poem whose poet is untranslated are all 404; untranslated term labels are omitted; `locales` lists; slugs paging; alternates.
  Verify: `bun run rust:fmt`, `bun run rust:lint`, `bun run rust:test`, `bun run rust:test:db`, `bun run openapi:snapshot`, `bun run openapi:check`, `bun run openapi:types`, `bun run openapi:types:check`, `bun run api:breaking` (must report additions only), `bun run api:compare` (existing operations byte-identical), `bun run api:conformance`, `bun run api:fuzz`.

**T4. API: terms, feelings, word endings (operations 9 to 17).**
Same layers and the same test pattern. Extra db tests: term page needs a translated poem; feeling verse join by `(poem_id, position)`; ending absent from `word_endings` is 404; gloss present and absent.
Verify: same commands as T3.

**T5. Web shell: locale layout, head props, sitemap helper.**
Files: `layouts/locale-layout.astro` + test; `components/layout/seo.astro`; `lib/server/sitemap.ts` + test; `lib/server/translations.ts` + test; `apps/web/src/test/api-results.ts` (default empty answers for the new paths).
Tests: locale layout emits `lang="en" dir="ltr"`, `og:locale en_US`; T0 tests still pass untouched; `urlsetXml` without alternates is byte-identical to before.
Verify: `bun run types`, `bun run test`, `bun run lint:check`, `bun run format:check`.

**T6. Web: home, poem, poets pages for locales.**
Files: `pages/[locale]/index.astro`, `poems/[slug].astro`, `poets/index.astro`, `poets/[slug].astro`, builders under `lib/seo/locale/`, JSON-LD changes, tests beside each page (AstroContainer with mocked `apiServer.GET`, per `docs/testing.md`).
Tests: `/xx/...` and `/ar/...` are 404 without an API call; API null is 404; 200 case asserts canonical, the full alternate set, og tags, `inLanguage`, `translationOfWork`, the original link with `hreflang="ar"`; cursor canonicalization 301s; filtered poets page is noindex.
Verify: `bun run types`, `bun run test`, `bun run knip`.

**T7. Web: term, feeling, and word ending pages for locales.**
Files: the remaining `pages/[locale]/...` files and builders, with tests of the same shape. Word page test asserts Arabic words carry `lang="ar"`, the search link is unchanged, and a gloss renders only when present.
Verify: as T6.

**T8. Sitemaps.**
Files: `pages/sitemap/[locale]/*.xml.ts` + tests; `pages/sitemap-index.xml.ts`.
Tests: index unchanged when counts are empty or the call fails; index lists only files with content; unknown locale is 404; entries carry `xhtml:link` for `ar`, the locales, and `x-default`.
Verify: `bun run test`.

**T9. Arabic-side alternates.**
Files: the Arabic pages listed in section 6, `lib/seo/taxonomy-pages.ts`, `lib/seo/poem-page.ts`.
Tests: with empty locales the T0 assertions hold; with `['en']` the head has `ar`, `en`, `x-default`, `og:locale:alternate`, and the poem JSON-LD has `workTranslation`; a failing call reports once and renders the T0 output; page 2 and filtered pages make no call.
Verify: `bun run test`, then `bun run smoke:dev` (the SEO suite must pass unchanged).

**T10. nginx, smoke, well-known.**
Files: `apps/web/nginx.conf`; `scripts/smoke/suites/routing.ts` (`/en`, `/en/poems/<fixture slug>`, `/xx`, `/ar`, `/ar/poems/<fixture slug>` are 404); `scripts/smoke/suites/api-contract.ts` (`GET /v1/translations` is 200 with an array, which exposes a prod that was deployed without a reseed); `scripts/smoke/suites/sitemaps.ts` (index has no locale entries on the sample). If a script test already reads `nginx.conf`, add cases for the two new patterns there.
Verify: `bun run test:scripts`, `bun run check:dockerfiles`, `bun run smoke:dev`, `bun run smoke:stack`, `bun run well-known:generate` (expect no diff).

**T11. Docs.**
Files: new `docs/i18n.md` (rules in 4.2, both workflows in section 8, the word-ending decision with its reason); `docs/domain.md` (Translation terms); `docs/exceptions.md` (entries in section 10); `docs/deployment/services.md` (cache-key patterns, locale sitemaps); `data/db/MAINTAINERS_GUIDE.md` (drop-in workflow, the `RESTRICT` behavior of merges); `apps/web/AGENTS.md`, `apps/api/AGENTS.md`, root `AGENTS.md` docs index; the open version's changelog release steps must say "reseed, then deploy".
Verify: `bun run format:check`, `bun run docs:diagrams:check`, then the full `bun run ci`.

Tasks T3 to T9 are each safe to merge alone because everything is gated by data that does not exist yet.

## 8. Owner workflows

**Add a translation (no code change, no deploy):**

1. On the local DB, following the `local-db-edit` skill: insert the `poet_translations` row, any term rows wanted for labels, then the `poem_translations` row and one `poem_translation_verses` row per Arabic verse position.
2. Start the dev stack and open `/en/poems/<slug>`, the poet page, and `/sitemap-index.xml`.
3. Take the dump snapshot and push it as the skill describes.
4. When the owner decides: `bun run db:reseed <dump>` on prod. Arabic pages pick up the hreflang alternates as their cached HTML expires (up to one day) or after a cache purge.
5. First content for a locale only: update the language line in `well-known/llms.web.md` and run `bun run well-known:generate`.

Handy seeds the owner can run later: `INSERT INTO feeling_translations (feeling_id, locale, name) SELECT id, 'en', wheel_term FROM feelings WHERE wheel_term IS NOT NULL;` and the same idea for `poets.name_en`. Ending pages should be translated parents first (the 36 one-letter endings), because the locale index lists one-letter endings.

**Add a locale (for example Japanese):**

1. `config.ts`: add `ja: { dir: 'ltr', ogLocale: 'ja_JP', htmlLang: 'ja' }`.
2. Add `apps/web/src/lib/i18n/messages/ja.ts`; `bun run types` fails until every key is present.
3. Load rows with `locale = 'ja'`.
   Routes, sitemaps, hreflang, nginx patterns, and the API are generic. Rows for a locale that is not yet in config are never served by the web, so data can be loaded ahead of time.

## 9. Risks and the test that guards each

| Risk                                                            | Guard                                                                                                                                                                               |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arabic head, JSON-LD, or sitemap bytes change                   | T0 assertions, never edited; `bun run smoke:dev` SEO and sitemap suites                                                                                                             |
| Existing API responses change                                   | No existing handler touched; `bun run api:compare`, `bun run api:breaking`, `bun run openapi:check`                                                                                 |
| `/[locale]` swallows unknown single-segment paths               | Page validates and rewrites to `/404`; smoke routing probes for `/xx` and the existing unknown-path probe. Note: such 404s now carry the `/[locale]` route label in request metrics |
| Arabic content reachable at `/ar/...` (duplicate content)       | `resolveLocale` rejects `ar`; SQL CHECK forbids `ar` rows; unit test and smoke probe                                                                                                |
| Locale URL falls back to Arabic text                            | Existence rules in the API; db tests for each rule; untranslated labels omitted                                                                                                     |
| Deploy lands before the reseed (tables missing)                 | Arabic lookups are tolerant and render today's page; errors are reported; smoke probe on `GET /v1/translations` fails loudly; changelog release steps                               |
| Locale listing pages share one nginx cache entry across cursors | The two map patterns; documented in services.md; verify with a fixture on `smoke:stack` when the first content exists                                                               |
| Thin locale pages (names without content)                       | "Listing needs an item" and "ending needs a description" rules; db tests                                                                                                            |
| Translations leak into search                                   | No search-indexer change; its tests run unchanged                                                                                                                                   |
| A corpus merge drops a translation                              | `ON DELETE RESTRICT`; documented in the maintainers guide                                                                                                                           |
| Stale Arabic HTML lacks new alternates for up to a day          | Accepted; documented in the workflow                                                                                                                                                |
| Conformance fails on empty tables                               | Scoped 404 allowance; remove it once a permanent fixture translation exists                                                                                                         |

## 10. Entries to add to `docs/exceptions.md`

1. Locale routing is a `[locale]` route folder, not Astro's `i18n` config (why: section 3).
2. Arabic UI strings are inline; only non-default locales have message catalogs.
3. Arabic pages make a tolerant call for translation alternates and render unchanged when it fails.
4. Conformance allows 404 for translations operations while the tables are empty.
5. `word_glosses` has no FK to `words`; the default locale literal `'ar'` is repeated in a SQL CHECK.
6. `/v1/translations/{locale}/terms/{kind}` and `/alternates/{kind}/{slug}` take the entity kind as a path parameter, where the rest of the API has one path per taxonomy (six identical tables, one handler).
7. Translated counts are computed live, with no stats tables.

## 11. Out of scope, stated so nobody assumes it

No poem or term content is translated. No language switcher. No change to Arabic copy, MCP, search, robots.txt, llms.txt, edge gateway, or Cloudflare. No loader script for bulk translation import (the tables accept plain SQL; a loader can come with the first real batch). Static pages are not localized.

## 12. Critical files

- `scripts/db/init.sh`
- `apps/api/src/lib.rs`
- `apps/web/src/components/layout/seo.astro`
- `apps/web/src/pages/sitemap-index.xml.ts`
- `apps/web/nginx.conf`
