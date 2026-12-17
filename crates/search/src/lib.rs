mod analysis;
mod arabic;
mod diacritics;
mod dictionary;
mod directory;
mod document;
pub mod fast_fields;
mod folding;
mod fuzzy;
mod schema;
mod spans;

pub use analysis::{Analysis, Analyzer, Normalizer, Token, letter_folding_rules};
pub use diacritics::is_diacritic_or_tatweel;
pub use dictionary::{Dictionary, DictionaryStems, NoDictionary};
pub use directory::{IndexName, index_path, open_for_search, stale_directories};
pub use document::{
    CLASSICAL_ERA_SLUGS, IndexedPoem, IndexedPoet, StoredPoem, StoredPoet, era_rank, poem_document,
    poet_document,
};
pub use fuzzy::{Similar, auto_distance, most_similar, similar_terms};
pub use schema::{
    Analyzed, ENGLISH_LOCALE, PoemFields, PoetFields, PositionCount, TextField, index_hash,
    poems_schema, poets_schema,
};
pub use spans::decode as decode_spans;
