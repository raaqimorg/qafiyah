# Search Indexer Agent Guide

This Rust binary builds the Tantivy search indexes that `apps/api` opens. It does these steps:

1. It reads poems and poets from Postgres, with their English translations.
2. It maps each poem and poet to an indexed document.
3. It writes the documents into the directory of each index (`poems-<hash>`, `poets-<hash>`), where the hash is the index hash from `crates/search`.
4. It commits, merges the index to one segment, and deletes older index directories.

A search keeps seeing the old documents until the commit, so a reindex has no visible effect on the API until it is done. `docs/search.md` explains what the documents contain and why (diacritics stripping, the stored original text, `name_sort`). The schema and the analysis rules are in `crates/search`.

## Shape

- `main.rs` reads the environment, opens the Hunspell dictionary (one Hunspell for each thread, and a cache of 2 million words) and a lazy Postgres connection, and runs `reindex::run`. `reindex.rs` builds each batch of documents on all cores with rayon, while it reads the next batch from Postgres. It prints its progress and its result as log lines, then exits with 0.
- `reindex.rs` holds the job.
  - It skips the reindex when both index directories of the current index hash already hold documents, unless the reindex is forced. In that case, it never connects to Postgres.
  - Otherwise, it reindexes the poems, then the poets. It streams batches by an id cursor, and reports progress every 10,000 documents.
  - An empty corpus is an error, and a failed write rolls back, so the index keeps its old documents.
- `corpus.rs` holds the corpus types (`CorpusPoem`, `CorpusPoet`), the `Corpus` trait that the job reads through, and `Progress`.
- `pg.rs` is `PgCorpus`, the `Corpus` adapter. It does the batched streaming reads through Diesel, over the schema in `crates/corpus`.
  - A page of poems is two queries: the poems' rows, then their verses.
  - Each poem's content is its verses joined by a newline. A full verse keeps the `*` between its two parts.
  - It reads the English title and verses of each poem (`poem_translations`, `poem_translation_verses`) and the English name and nickname of each poet (`poet_translations`). A row without a translation leaves the English fields empty.
- `indexed.rs` maps a corpus poem or poet to its indexed document (`to_indexed_poem`, `to_indexed_poet`).
- `arabic.rs` does the diacritics stripping, and the sort folding that comes from the letter-folding rules in `crates/search/analysis.json`. `arabic-text.vectors.json` is the fixture for the `matches_the_shared_vectors` test, which holds this crate's output to it.
- `error.rs` is `IndexerError`. It says which side failed (the configuration, Postgres, or the search index), and keeps the message of each failure.
- `log.rs` writes one-line structured log output.

## Environment

| Variable                | Meaning                                                     |
| ----------------------- | ----------------------------------------------------------- |
| `DATABASE_URL`          | Postgres, the read-only `qafiyah_api` role                  |
| `SEARCH_INDEX_DIR`      | the root of the Tantivy indexes                             |
| `SEARCH_DICTIONARY_DIR` | the Hunspell dictionary                                     |
| `SEARCH_INDEXER_FORCE`  | `true` reindexes even when the indexes hold their documents |

`qafiyah-search-indexer dirs` prints the names of the two index directories (the index name and its index hash), and exits. The scripts in `scripts/data/` key the prebuilt indexes by them.

## Tests

The tests are inline, next to the code that they cover.

- The `reindex.rs` tests run the whole job against an in-memory corpus and a temporary directory. They cover a full reindex, the skip and the forced reindex, a search during a reindex, a failed reindex, and an empty corpus.
- `pg.rs` holds a database-backed test of `PgCorpus`. It returns early unless `QAFIYAH_TEST_DATABASE_URL` is set, so plain `cargo test` needs no infrastructure. `bun run rust:test:db` sets it from the dev stack. The `db` phase of CI runs it on the sample.

## Deliberate, non-obvious behavior

See the "Search indexer" section of `docs/exceptions.md`.
