# qafiyah-search

The Arabic analysis that the search index uses: the same tokens that the Elasticsearch analyzers give, written in Rust.

- `analysis.json` holds the rules. It is a copy of the `analysis` block of `crates/elasticsearch/schema.json`, and a test fails when the two differ.
- `src/analysis.rs` reads the rules and runs the standard tokenizer, the char filters, and the token filters.
- `src/folding.rs` runs the char filters, and maps each offset back to the original text the way Lucene does.
- `src/arabic.rs` ports Lucene's Arabic normalizer, light stemmer, and stop list.
- `src/dictionary.rs` stems through the Ayaspell dictionary with the C++ Hunspell library, on its own threads, with Lucene's `longest_only` choice.
- Synonym groups write every member as the first member, at index time and at query time, also after stemming.

## Tests

- `analysis.vectors.json` holds the tokens that Elasticsearch gave for the ranking queries, the poet cases, and a sample of titles, names, and verses. Record it again with `bun run es:analyze-vectors` on the dev stack after a change to the rules.
- `cargo run --release -p qafiyah-search --example analysis_parity -- <words.tsv>` measures the stems of a word list against Elasticsearch's.
