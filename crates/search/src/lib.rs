mod analysis;
mod arabic;
mod dictionary;
mod directory;
mod document;
pub mod fast_fields;
mod folding;
mod fuzzy;
mod schema;
mod spans;
mod tashkeel;

pub use analysis::{Analysis, Analyzer, Normalizer, Token, folding_rules};
pub use dictionary::{Dictionary, DictionaryStems, NoDictionary};
pub use directory::{IndexName, index_path, open_for_search, stale_directories};
pub use document::{
    CLASSICAL_ERA_SLUGS, Poem, PoemSource, Poet, PoetSource, era_rank, poem_document, poet_document,
};
pub use fuzzy::{Similar, auto_distance, most_similar, similar_terms};
pub use schema::{
    Analyzed, ENGLISH, PoemFields, PoetFields, TextField, poems_schema, poets_schema, schema_hash,
};
pub use spans::decode as decode_spans;
pub use tashkeel::is_tashkeel;
