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

const INDEX_VERSION: u32 = 1;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Analyzed {
    Text(Analyzer),
    WholeValue(Normalizer),
}

#[derive(Clone, Copy, Debug)]
pub struct TextField {
    pub field: Field,
    pub analyzed: Analyzed,
}

#[derive(Clone, Copy, Debug)]
pub struct PositionCount {
    pub text: TextField,
    pub count: Field,
}

#[derive(Clone, Copy, Debug)]
pub struct PoemFields {
    pub id: Field,
    pub primary_id: Field,
    pub is_primary: Field,
    pub viewer_count: Field,
    pub era_rank: Field,
    pub poet_poem_count: Field,
    pub poet_slug: Field,
    pub era_slug: Field,
    pub meter_slug: Field,
    pub theme_slug: Field,
    pub rhyme_slug: Field,
    pub poem_type_slug: Field,
    pub collection_slug: Field,
    pub title: TextField,
    pub title_hamza_kept: TextField,
    pub title_hamza_spelled: TextField,
    pub title_exact: TextField,
    pub title_stemmed: TextField,
    pub content: TextField,
    pub content_hamza_kept: TextField,
    pub content_hamza_spelled: TextField,
    pub content_stemmed: TextField,
    pub poet_name: TextField,
    pub poet_name_stemmed: TextField,
    pub poet_name_name_normalized: TextField,
    pub poet_name_compact: TextField,
    pub collection_name: TextField,
    pub collection_name_stemmed: TextField,
    pub title_en: TextField,
    pub content_en: TextField,
    pub poet_name_en: TextField,
    pub content_spans: Field,
    pub content_stemmed_spans: Field,
    pub content_hamza_kept_spans: Field,
    pub content_en_spans: Field,
    pub position_counts: [PositionCount; 1],
    pub stored: Field,
}

#[derive(Clone, Copy, Debug)]
pub struct PoetFields {
    pub id: Field,
    pub poem_count: Field,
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
    pub position_counts: [PositionCount; 6],
    pub stored: Field,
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

fn whole_value(builder: &mut SchemaBuilder, name: &str, normalizer: Normalizer) -> TextField {
    TextField {
        field: builder.add_text_field(name, indexed_text()),
        analyzed: Analyzed::WholeValue(normalizer),
    }
}

fn slug_field(builder: &mut SchemaBuilder, name: &str) -> Field {
    builder.add_text_field(name, STRING)
}

pub fn poems_schema() -> (Schema, PoemFields) {
    let mut builder = Schema::builder();
    let poet_name_name_normalized = text(
        &mut builder,
        "poet_name_name_normalized",
        Analyzer::NameNormalized,
    );
    let fields = PoemFields {
        id: builder.add_i64_field(fast_fields::ID, FAST | INDEXED),
        primary_id: builder.add_i64_field(fast_fields::PRIMARY_ID, FAST),
        is_primary: builder.add_bool_field(fast_fields::IS_PRIMARY, FAST | INDEXED),
        viewer_count: builder.add_i64_field(fast_fields::VIEWER_COUNT, FAST),
        era_rank: builder.add_u64_field(fast_fields::ERA_RANK, FAST),
        poet_poem_count: builder.add_i64_field("poet_poem_count", FAST | INDEXED),
        poet_slug: slug_field(&mut builder, "poet_slug"),
        era_slug: slug_field(&mut builder, "era_slug"),
        meter_slug: slug_field(&mut builder, "meter_slug"),
        theme_slug: slug_field(&mut builder, "theme_slug"),
        rhyme_slug: slug_field(&mut builder, "rhyme_slug"),
        poem_type_slug: slug_field(&mut builder, "poem_type_slug"),
        collection_slug: slug_field(&mut builder, "collection_slug"),
        title: text(&mut builder, "title", Analyzer::Normalized),
        title_hamza_kept: text(&mut builder, "title_hamza_kept", Analyzer::HamzaKept),
        title_hamza_spelled: text(&mut builder, "title_hamza_spelled", Analyzer::HamzaSpelled),
        title_exact: whole_value(&mut builder, "title_exact", Normalizer::Exact),
        title_stemmed: text(&mut builder, "title_stemmed", Analyzer::Stemmed),
        content: text(&mut builder, "content", Analyzer::Normalized),
        content_hamza_kept: text(&mut builder, "content_hamza_kept", Analyzer::HamzaKept),
        content_hamza_spelled: text(
            &mut builder,
            "content_hamza_spelled",
            Analyzer::HamzaSpelled,
        ),
        content_stemmed: text(&mut builder, "content_stemmed", Analyzer::Stemmed),
        poet_name: text(&mut builder, "poet_name", Analyzer::Normalized),
        poet_name_stemmed: text(&mut builder, "poet_name_stemmed", Analyzer::Stemmed),
        poet_name_name_normalized,
        poet_name_compact: whole_value(&mut builder, "poet_name_compact", Normalizer::Compact),
        collection_name: text(&mut builder, "collection_name", Analyzer::Normalized),
        collection_name_stemmed: text(&mut builder, "collection_name_stemmed", Analyzer::Stemmed),
        title_en: text(&mut builder, "title_en", Analyzer::EnglishStemmed),
        content_en: text(&mut builder, "content_en", Analyzer::EnglishStemmed),
        poet_name_en: text(&mut builder, "poet_name_en", Analyzer::EnglishStemmed),
        content_spans: builder.add_bytes_field("content_spans", STORED),
        content_stemmed_spans: builder.add_bytes_field("content_stemmed_spans", STORED),
        content_hamza_kept_spans: builder.add_bytes_field("content_hamza_kept_spans", STORED),
        content_en_spans: builder.add_bytes_field("content_en_spans", STORED),
        position_counts: [PositionCount {
            text: poet_name_name_normalized,
            count: builder.add_u64_field("poet_name_name_normalized_position_count", FAST),
        }],
        stored: builder.add_text_field("stored", STORED),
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
    let position_counts = [
        (name, "name_position_count"),
        (name_stemmed, "name_stemmed_position_count"),
        (name_autocomplete, "name_autocomplete_position_count"),
        (nickname, "nickname_position_count"),
        (nickname_stemmed, "nickname_stemmed_position_count"),
        (
            nickname_autocomplete,
            "nickname_autocomplete_position_count",
        ),
    ]
    .map(|(text, count)| PositionCount {
        text,
        count: builder.add_u64_field(count, FAST),
    });
    let fields = PoetFields {
        id: builder.add_i64_field(fast_fields::ID, FAST | INDEXED),
        poem_count: builder.add_i64_field(fast_fields::POEM_COUNT, FAST),
        name_sort: builder.add_text_field(fast_fields::NAME_SORT, STRING | FAST),
        era_slug: slug_field(&mut builder, "era_slug"),
        name,
        name_exact: whole_value(&mut builder, "name_exact", Normalizer::Exact),
        name_compact: whole_value(&mut builder, "name_compact", Normalizer::Compact),
        name_stemmed,
        name_autocomplete,
        nickname,
        nickname_stemmed,
        nickname_autocomplete,
        name_en: text(&mut builder, "name_en", Analyzer::EnglishStemmed),
        name_en_autocomplete: text(
            &mut builder,
            "name_en_autocomplete",
            Analyzer::EnglishAutocomplete,
        ),
        nickname_en: text(&mut builder, "nickname_en", Analyzer::EnglishStemmed),
        position_counts,
        stored: builder.add_text_field("stored", STORED),
    };
    (builder.build(), fields)
}

pub fn index_hash(schema: &Schema) -> String {
    let mut hasher = Sha256::new();
    hasher.update(serde_json::to_vec(schema).unwrap_or_default());
    hasher.update(include_bytes!("../analysis.json"));
    hasher.update(include_bytes!("../arabic-stopwords.txt"));
    hasher.update(INDEX_VERSION.to_be_bytes());
    let digest = hasher.finalize();
    digest
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>()
        .chars()
        .take(INDEX_HASH_LENGTH)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const INDEXED_SOURCE_SHA256: &str =
        "858010a9a6f5257076fa60ea94d372da279511016da6106631709841b5b54788";

    #[test]
    fn a_change_to_the_indexed_code_bumps_the_index_version_or_updates_this_checksum() {
        let mut hasher = Sha256::new();
        for source in [
            include_bytes!("document.rs").as_slice(),
            include_bytes!("analysis.rs"),
            include_bytes!("arabic.rs"),
            include_bytes!("folding.rs"),
            include_bytes!("dictionary.rs"),
            include_bytes!("../hunspell/ar/ar.aff"),
            include_bytes!("../hunspell/ar/ar.dic"),
        ] {
            hasher.update(source);
        }
        let checksum: String = hasher
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        assert_eq!(
            checksum, INDEXED_SOURCE_SHA256,
            "The code that builds index documents or analyzes text changed. If the change can change what the index holds, add 1 to INDEX_VERSION, so the next deploy reindexes. Either way, set INDEXED_SOURCE_SHA256 to {checksum}."
        );
    }
}
