use sha2::{Digest, Sha256};
use tantivy::schema::{
    FAST, Field, INDEXED, IndexRecordOption, STORED, STRING, Schema, SchemaBuilder,
    TextFieldIndexing, TextOptions,
};

use crate::analysis::{Analyzer, Normalizer};
use crate::fast_fields;

pub const ENGLISH_LOCALE: &str = "en";
const RAW_TOKENIZER: &str = "raw";
const INDEX_HASH_LENGTH: usize = 16;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Analyzed {
    Text(Analyzer),
    Whole(Normalizer),
}

#[derive(Clone, Copy, Debug)]
pub struct TextField {
    pub field: Field,
    pub analyzed: Analyzed,
}

#[derive(Clone, Copy, Debug)]
pub struct PoemFields {
    pub id: Field,
    pub primary_id: Field,
    pub is_primary: Field,
    pub viewers: Field,
    pub era_rank: Field,
    pub poet_poems_count: Field,
    pub poet_slug: Field,
    pub era_slug: Field,
    pub meter_slug: Field,
    pub theme_slug: Field,
    pub rhyme_slug: Field,
    pub poem_type_slug: Field,
    pub collection_slug: Field,
    pub title: TextField,
    pub title_hamza: TextField,
    pub title_spelled: TextField,
    pub title_exact: TextField,
    pub title_stemmed: TextField,
    pub content: TextField,
    pub content_hamza: TextField,
    pub content_spelled: TextField,
    pub content_stemmed: TextField,
    pub poet_name: TextField,
    pub poet_name_stemmed: TextField,
    pub poet_name_name: TextField,
    pub poet_name_compact: TextField,
    pub collection_name: TextField,
    pub collection_name_stemmed: TextField,
    pub title_en: TextField,
    pub content_en: TextField,
    pub poet_name_en: TextField,
    pub content_spans: Field,
    pub content_stemmed_spans: Field,
    pub content_hamza_spans: Field,
    pub content_en_spans: Field,
    pub lengths: [(TextField, Field); 1],
    pub source: Field,
}

#[derive(Clone, Copy, Debug)]
pub struct PoetFields {
    pub id: Field,
    pub poems_count: Field,
    pub name_sort: Field,
    pub era_slug: Field,
    pub name: TextField,
    pub name_exact: TextField,
    pub name_compact: TextField,
    pub name_stemmed: TextField,
    pub name_autocomplete: TextField,
    pub nickname: TextField,
    pub nickname_stemmed: TextField,
    pub nickname_autocomplete: TextField,
    pub name_en: TextField,
    pub name_en_autocomplete: TextField,
    pub nickname_en: TextField,
    pub lengths: [(TextField, Field); 6],
    pub source: Field,
}

fn indexed_text() -> TextOptions {
    TextOptions::default().set_indexing_options(
        TextFieldIndexing::default()
            .set_tokenizer(RAW_TOKENIZER)
            .set_index_option(IndexRecordOption::WithFreqsAndPositions),
    )
}

fn text(builder: &mut SchemaBuilder, name: &str, analyzer: Analyzer) -> TextField {
    TextField {
        field: builder.add_text_field(name, indexed_text()),
        analyzed: Analyzed::Text(analyzer),
    }
}

fn whole(builder: &mut SchemaBuilder, name: &str, normalizer: Normalizer) -> TextField {
    TextField {
        field: builder.add_text_field(name, indexed_text()),
        analyzed: Analyzed::Whole(normalizer),
    }
}

fn slug_field(builder: &mut SchemaBuilder, name: &str) -> Field {
    builder.add_text_field(name, STRING)
}

pub fn poems_schema() -> (Schema, PoemFields) {
    let mut builder = Schema::builder();
    let poet_name_name = text(&mut builder, "poetName_name", Analyzer::NameNormalized);
    let fields = PoemFields {
        id: builder.add_i64_field(fast_fields::ID, FAST | INDEXED),
        primary_id: builder.add_i64_field(fast_fields::PRIMARY_ID, FAST),
        is_primary: builder.add_bool_field(fast_fields::IS_PRIMARY, FAST | INDEXED),
        viewers: builder.add_i64_field(fast_fields::VIEWERS, FAST),
        era_rank: builder.add_u64_field(fast_fields::ERA_RANK, FAST),
        poet_poems_count: builder.add_i64_field("poetPoemsCount", FAST | INDEXED),
        poet_slug: slug_field(&mut builder, "poetSlug"),
        era_slug: slug_field(&mut builder, "eraSlug"),
        meter_slug: slug_field(&mut builder, "meterSlug"),
        theme_slug: slug_field(&mut builder, "themeSlug"),
        rhyme_slug: slug_field(&mut builder, "rhymeSlug"),
        poem_type_slug: slug_field(&mut builder, "poemTypeSlug"),
        collection_slug: slug_field(&mut builder, "collectionSlug"),
        title: text(&mut builder, "title", Analyzer::Normalized),
        title_hamza: text(&mut builder, "title_hamza", Analyzer::HamzaKept),
        title_spelled: text(&mut builder, "title_spelled", Analyzer::HamzaSpelled),
        title_exact: whole(&mut builder, "title_exact", Normalizer::Exact),
        title_stemmed: text(&mut builder, "title_stemmed", Analyzer::Stemmed),
        content: text(&mut builder, "content", Analyzer::Normalized),
        content_hamza: text(&mut builder, "content_hamza", Analyzer::HamzaKept),
        content_spelled: text(&mut builder, "content_spelled", Analyzer::HamzaSpelled),
        content_stemmed: text(&mut builder, "content_stemmed", Analyzer::Stemmed),
        poet_name: text(&mut builder, "poetName", Analyzer::Normalized),
        poet_name_stemmed: text(&mut builder, "poetName_stemmed", Analyzer::Stemmed),
        poet_name_name,
        poet_name_compact: whole(&mut builder, "poetName_compact", Normalizer::Compact),
        collection_name: text(&mut builder, "collectionName", Analyzer::Normalized),
        collection_name_stemmed: text(&mut builder, "collectionName_stemmed", Analyzer::Stemmed),
        title_en: text(&mut builder, "title_en", Analyzer::English),
        content_en: text(&mut builder, "content_en", Analyzer::English),
        poet_name_en: text(&mut builder, "poetName_en", Analyzer::English),
        content_spans: builder.add_bytes_field("contentSpans", STORED),
        content_stemmed_spans: builder.add_bytes_field("contentStemmedSpans", STORED),
        content_hamza_spans: builder.add_bytes_field("contentHamzaSpans", STORED),
        content_en_spans: builder.add_bytes_field("contentEnSpans", STORED),
        lengths: [(
            poet_name_name,
            builder.add_u64_field("poetName_name_length", FAST),
        )],
        source: builder.add_text_field("source", STORED),
    };
    (builder.build(), fields)
}

pub fn poets_schema() -> (Schema, PoetFields) {
    let mut builder = Schema::builder();
    let name = text(&mut builder, "name", Analyzer::NameNormalized);
    let name_stemmed = text(&mut builder, "name_stemmed", Analyzer::NameStemmed);
    let name_autocomplete = text(
        &mut builder,
        "name_autocomplete",
        Analyzer::NameAutocomplete,
    );
    let nickname = text(&mut builder, "nickname", Analyzer::NameNormalized);
    let nickname_stemmed = text(&mut builder, "nickname_stemmed", Analyzer::NameStemmed);
    let nickname_autocomplete = text(
        &mut builder,
        "nickname_autocomplete",
        Analyzer::NameAutocomplete,
    );
    let lengths = [
        (name, "name_length"),
        (name_stemmed, "name_stemmed_length"),
        (name_autocomplete, "name_autocomplete_length"),
        (nickname, "nickname_length"),
        (nickname_stemmed, "nickname_stemmed_length"),
        (nickname_autocomplete, "nickname_autocomplete_length"),
    ]
    .map(|(field, length)| (field, builder.add_u64_field(length, FAST)));
    let fields = PoetFields {
        id: builder.add_i64_field(fast_fields::ID, FAST | INDEXED),
        poems_count: builder.add_i64_field(fast_fields::POEMS_COUNT, FAST),
        name_sort: builder.add_text_field("nameSort", STRING | FAST),
        era_slug: slug_field(&mut builder, "eraSlug"),
        name,
        name_exact: whole(&mut builder, "name_exact", Normalizer::Exact),
        name_compact: whole(&mut builder, "name_compact", Normalizer::Compact),
        name_stemmed,
        name_autocomplete,
        nickname,
        nickname_stemmed,
        nickname_autocomplete,
        name_en: text(&mut builder, "name_en", Analyzer::English),
        name_en_autocomplete: text(
            &mut builder,
            "name_en_autocomplete",
            Analyzer::EnglishAutocomplete,
        ),
        nickname_en: text(&mut builder, "nickname_en", Analyzer::English),
        lengths,
        source: builder.add_text_field("source", STORED),
    };
    (builder.build(), fields)
}

pub fn index_hash(schema: &Schema) -> String {
    let mut hasher = Sha256::new();
    hasher.update(serde_json::to_vec(schema).unwrap_or_default());
    hasher.update(include_bytes!("../analysis.json"));
    hasher.update(include_bytes!("../arabic-stopwords.txt"));
    hasher.update(env!("CARGO_PKG_VERSION").as_bytes());
    hasher.update(include_bytes!("document.rs"));
    hasher.update(include_bytes!("analysis.rs"));
    hasher.update(include_bytes!("arabic.rs"));
    hasher.update(include_bytes!("folding.rs"));
    let digest = hasher.finalize();
    digest
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>()
        .chars()
        .take(INDEX_HASH_LENGTH)
        .collect()
}
