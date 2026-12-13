# Search Indexer Agent Guide

This Rust binary builds the Tantivy search indexes that `apps/api` opens. It does these steps:

1. It reads poems and poets from Postgres, with their English translations.
2. It maps each row to a document.
3. It writes the documents into the directory of each index (`poems-<hash>`, `poets-<hash>`), where the hash is the schema hash from `crates/search`.
4. It commits, merges the index to one segment, and deletes older index directories.

A search keeps seeing the old documents until the commit, so a rebuild has no visible effect on the API until it is done. `docs/search.md` explains what the documents contain and why (tashkeel stripping, the `*Display` fields, `nameSort`). The schema and the analysis rules are in `crates/search`.

## Shape

- `main.rs` reads the environment, opens the Hunspell dictionary and a lazy Postgres connection, and runs `build::rebuild`. It prints its progress and its result as log lines, then exits with 0.
- `build.rs` holds the job.
  - It skips the rebuild when both index directories of the current schema hash already hold documents, unless the rebuild is forced. In that case, it never connects to Postgres.
  - Otherwise, it rebuilds the poems, then the poets. It streams batches by an id cursor, and reports progress every 10,000 documents.
  - An empty corpus is an error, and a failed write rolls back, so the index keeps its old documents.
- `corpus.rs` holds the `CorpusSource` trait that the job reads through, and `Progress`.
- `pg.rs` is `PgCorpus`, the `CorpusSource` adapter. It does the batched streaming reads through Diesel, over the schema in `crates/corpus`.
  - A page of poems is two queries: the poems' rows, then their verses.
  - Each poem's content is its stored rows joined by a newline. A full verse keeps the `*` between its hemistichs.
  - It reads the English title and verses of each poem (`poem_translations`, `poem_translation_verses`) and the English name and nickname of each poet (`poet_translations`). A row without a translation leaves the English fields empty.
- `docs.rs` maps a row to a document (`to_poem_doc`, `to_poet_doc`).
- `arabic.rs` does the tashkeel stripping, and the sort folding that comes from the letter-folding rules in `crates/search/analysis.json`. `arabic-text.vectors.json` is the fixture for the `matches_the_shared_vectors` test, which holds this crate's output to it.
- `error.rs` is `IndexerError`. It says which side failed (the configuration, Postgres, or the search index), and keeps the message of each failure.
- `log.rs` writes one-line structured log output.

## Environment

| Variable                | Meaning                                                    |
| ----------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`          | Postgres, the read-only `qafiyah_api` role                 |
| `SEARCH_INDEX_DIR`      | the root of the Tantivy indexes                            |
| `SEARCH_DICTIONARY_DIR` | the Hunspell dictionary                                    |
| `SEARCH_INDEXER_FORCE`  | `true` rebuilds even when the indexes hold their documents |

`qafiyah-search-indexer dirs` prints the names of the two index directories (the index name and its schema hash), and exits. The scripts in `scripts/data/` key the prebuilt indexes by them.

## Tests

The tests are inline, next to the code that they cover.

- The `build.rs` tests run the whole job against an in-memory corpus and a temporary directory. They cover a full rebuild, the skip and the forced rebuild, a search during a rebuild, a failed rebuild, and an empty corpus.
- `pg.rs` holds a database-backed test of `PgCorpus`. It returns early unless `QAFIYAH_TEST_DATABASE_URL` is set, so plain `cargo test` needs no infrastructure. `bun run rust:test:db` sets it from the dev stack. The `db` phase of CI runs it on the sample.

## Deliberate, non-obvious behavior

See the "Search indexer" section of `docs/exceptions.md`.
