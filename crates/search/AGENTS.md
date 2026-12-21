# qafiyah-search

The Arabic analysis and the index schema that the search index uses. The analysis is a Rust port of the Elasticsearch analyzers that search ran on until version 34, and gives the same tokens.

- "Reindex" is the one word for a full rebuild of both indexes. A change to the index hash needs one.
- `analysis.json` holds the rules, in the shape of an Elasticsearch `analysis` block.
- `src/analysis.rs` reads the rules and runs the standard tokenizer, the char filters, and the token filters.
- `src/folding.rs` runs the char filters, and maps each offset back to the original text the way Lucene does.
- `src/arabic.rs` ports Lucene's Arabic normalizer, light stemmer, and stop list.
- `src/diacritics.rs` says which characters are diacritics or the tatweel (`is_diacritic_or_tatweel`).
- `src/schema.rs` builds both schemas and the index hash (the schema, `analysis.json`, the stopwords, and `INDEX_VERSION`). Its test fails when the document or analysis code, or the Hunspell dictionary, changes: raise `INDEX_VERSION` if the change can change the index, and update `INDEXED_SOURCE_SHA256` either way. Index fields and stored keys are `snake_case`.
- `src/fast_fields.rs` names the fast fields that the API reads by name.
- `src/document.rs` holds the indexed documents (`IndexedPoem`, `IndexedPoet`) and the stored ones (`StoredPoem`, `StoredPoet`), and writes them as Tantivy documents.
- `src/dictionary.rs` stems through the Ayaspell dictionary in `hunspell/ar/` with the C++ Hunspell library, with Lucene's `longest_only` choice, behind one concurrent cache (`quick_cache`). `Dictionary::open` serves the API from its own threads. It returns when every thread has loaded the dictionary, and it gives a word no stem when no thread answers within `STEM_ANSWER_WAIT` (1 second). `Dictionary::open_per_thread` gives each indexer thread its own Hunspell, because the shared threads and the job channel kept 10 indexer threads barely faster than 1. Hunspell 1.7.1 counts the users of one global Unicode table without a lock, so one lock (`HUNSPELL_LIFETIMES`) covers every Hunspell's creation and drop. Without it, dictionaries opened and dropped on parallel threads (as the db tests do) can free the table under a live one and crash the process.
- A synonym group writes the word, then the group's other members in rule order, at the same position, as Elasticsearch did. The API scores those stacked words as one synonym term, and a phrase over them as Lucene's multi-phrase.
- Three English analyzers read the English fields: `english_stemmed` lowercases and stems with the Snowball English stemmer of the `frostem` crate, `english_plain` only lowercases, and `english_autocomplete` adds edge n-grams for poet names. All three turn digits of any script into 0-9 (`decimal_digit`), as the Arabic analyzers do, so `٣٣` finds an English `33`.
- Poet name fields store their length in positions (`*_position_count`), because Lucene leaves stacked words out of a field's length.

## Tests

- `analysis.vectors.json` holds the tokens that Elasticsearch gave for the ranking queries, the poet cases, and a sample of titles, names, and verses. No tool records it again. A change to the rules that changes tokens on purpose updates the affected vectors by hand, in the same change.
