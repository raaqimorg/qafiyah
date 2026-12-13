use serde::{Deserialize, Serialize};
use tantivy::TantivyDocument;
use tantivy::tokenizer::{PreTokenizedString, Token as TantivyToken};

use crate::analysis::{Analysis, Analyzer};
use crate::dictionary::DictionaryStems;
use crate::schema::{Analyzed, PoemFields, PoetFields, TextField};
use crate::spans::encode as encode_spans;

const KEYWORD_MAX_LETTERS: usize = 256;

pub const CLASSICAL_ERA_SLUGS: [&str; 8] = [
    "jahili", "islami", "umawi", "abbasi", "andalusi", "fatimi", "ayyubi", "mamluki",
];

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PoemSource {
    pub slug: String,
    pub title_display: String,
    pub content: String,
    pub poet_name_display: String,
    pub poet_slug: String,
    pub poet_has_avatar: bool,
    pub poet_is_anonymous: bool,
    pub meter_name: String,
    pub meter_slug: String,
    pub era_name: String,
    pub era_slug: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub content_en: String,
}

#[derive(Clone, Debug, Default)]
pub struct Poem {
    pub id: i64,
    pub title: String,
    pub poet_name: String,
    pub theme_slug: String,
    pub rhyme_slug: String,
    pub poem_type_slug: String,
    pub collection_slug: String,
    pub collection_name: String,
    pub poet_poems_count: i64,
    pub primary_id: i64,
    pub is_primary: bool,
    pub viewers: Option<i64>,
    pub title_en: String,
    pub poet_name_en: String,
    pub source: PoemSource,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PoetSource {
    pub id: i64,
    pub slug: String,
    pub name_display: String,
    pub name_sort: String,
    pub era_name: String,
    pub era_slug: String,
    pub poems_count: i64,
}

#[derive(Clone, Debug, Default)]
pub struct Poet {
    pub name: String,
    pub nickname: String,
    pub name_en: String,
    pub nickname_en: String,
    pub source: PoetSource,
}

pub fn era_rank(era_slug: &str) -> u64 {
    CLASSICAL_ERA_SLUGS
        .iter()
        .rev()
        .position(|slug| *slug == era_slug)
        .and_then(|at| u64::try_from(at.saturating_add(1)).ok())
        .unwrap_or(0)
}

fn add_text(
    document: &mut TantivyDocument,
    field: TextField,
    text: &str,
    analysis: &Analysis,
    stems: &dyn DictionaryStems,
) {
    let tokens: Vec<TantivyToken> = match field.analyzed {
        Analyzed::Text(analyzer) => analysis
            .analyze(analyzer, text, stems)
            .into_iter()
            .map(|token| TantivyToken {
                offset_from: token.start,
                offset_to: token.end,
                position: token.position,
                text: token.text,
                position_length: 1,
            })
            .collect(),
        Analyzed::Whole(normalizer) => {
            if text.chars().count() > KEYWORD_MAX_LETTERS {
                return;
            }
            vec![TantivyToken {
                offset_from: 0,
                offset_to: text.len(),
                position: 0,
                text: analysis.normalize(normalizer, text),
                position_length: 1,
            }]
        }
    };
    document.add_pre_tokenized_text(
        field.field,
        PreTokenizedString {
            text: text.to_owned(),
            tokens,
        },
    );
}

pub fn poem_document(
    fields: &PoemFields,
    poem: &Poem,
    analysis: &Analysis,
    stems: &dyn DictionaryStems,
) -> TantivyDocument {
    let mut document = TantivyDocument::default();
    document.add_i64(fields.id, poem.id);
    document.add_i64(fields.primary_id, poem.primary_id);
    document.add_bool(fields.is_primary, poem.is_primary);
    document.add_i64(fields.viewers, poem.viewers.unwrap_or(0));
    document.add_u64(fields.era_rank, era_rank(&poem.source.era_slug));
    document.add_i64(fields.poet_poems_count, poem.poet_poems_count);
    for (field, value) in [
        (fields.poet_slug, &poem.source.poet_slug),
        (fields.era_slug, &poem.source.era_slug),
        (fields.meter_slug, &poem.source.meter_slug),
        (fields.theme_slug, &poem.theme_slug),
        (fields.rhyme_slug, &poem.rhyme_slug),
        (fields.poem_type_slug, &poem.poem_type_slug),
        (fields.collection_slug, &poem.collection_slug),
    ] {
        document.add_text(field, value);
    }
    for field in [
        fields.title,
        fields.title_hamza,
        fields.title_spelled,
        fields.title_exact,
        fields.title_stemmed,
    ] {
        add_text(&mut document, field, &poem.title, analysis, stems);
    }
    for field in [
        fields.content,
        fields.content_hamza,
        fields.content_spelled,
        fields.content_stemmed,
    ] {
        add_text(&mut document, field, &poem.source.content, analysis, stems);
    }
    for field in [
        fields.poet_name,
        fields.poet_name_stemmed,
        fields.poet_name_name,
        fields.poet_name_compact,
    ] {
        add_text(&mut document, field, &poem.poet_name, analysis, stems);
    }
    for field in [fields.collection_name, fields.collection_name_stemmed] {
        add_text(&mut document, field, &poem.collection_name, analysis, stems);
    }
    for (field, text) in [
        (fields.title_en, &poem.title_en),
        (fields.content_en, &poem.source.content_en),
        (fields.poet_name_en, &poem.poet_name_en),
    ] {
        add_text(&mut document, field, text, analysis, stems);
    }
    for (field, length) in fields.lengths {
        document.add_u64(length, positions(field, &poem.poet_name, analysis, stems));
    }
    let normalized = analysis.positions(Analyzer::Normalized, &poem.source.content);
    for (field, analyzer) in [
        (fields.content_stemmed_spans, Analyzer::Stemmed),
        (fields.content_hamza_spans, Analyzer::HamzaKept),
    ] {
        let own = analysis.positions(analyzer, &poem.source.content);
        let stored = if own == normalized {
            Vec::new()
        } else {
            encode_spans(&own)
        };
        document.add_bytes(field, &stored);
    }
    document.add_bytes(fields.content_spans, &encode_spans(&normalized));
    document.add_bytes(
        fields.content_en_spans,
        &encode_spans(&analysis.positions(Analyzer::English, &poem.source.content_en)),
    );
    document.add_text(
        fields.source,
        serde_json::to_string(&poem.source).unwrap_or_default(),
    );
    document
}

pub fn poet_document(
    fields: &PoetFields,
    poet: &Poet,
    analysis: &Analysis,
    stems: &dyn DictionaryStems,
) -> TantivyDocument {
    let mut document = TantivyDocument::default();
    document.add_i64(fields.id, poet.source.id);
    document.add_i64(fields.poems_count, poet.source.poems_count);
    document.add_text(fields.name_sort, &poet.source.name_sort);
    document.add_text(fields.era_slug, &poet.source.era_slug);
    for field in [
        fields.name,
        fields.name_exact,
        fields.name_compact,
        fields.name_stemmed,
        fields.name_autocomplete,
    ] {
        add_text(&mut document, field, &poet.name, analysis, stems);
    }
    for field in [
        fields.nickname,
        fields.nickname_stemmed,
        fields.nickname_autocomplete,
    ] {
        add_text(&mut document, field, &poet.nickname, analysis, stems);
    }
    for (field, text) in [
        (fields.name_en, &poet.name_en),
        (fields.name_en_autocomplete, &poet.name_en),
        (fields.nickname_en, &poet.nickname_en),
    ] {
        add_text(&mut document, field, text, analysis, stems);
    }
    for (field, length) in fields.lengths {
        let text = if field.field == fields.nickname.field
            || field.field == fields.nickname_stemmed.field
            || field.field == fields.nickname_autocomplete.field
        {
            &poet.nickname
        } else {
            &poet.name
        };
        document.add_u64(length, positions(field, text, analysis, stems));
    }
    document.add_text(
        fields.source,
        serde_json::to_string(&poet.source).unwrap_or_default(),
    );
    document
}

fn positions(
    field: TextField,
    text: &str,
    analysis: &Analysis,
    stems: &dyn DictionaryStems,
) -> u64 {
    let Analyzed::Text(analyzer) = field.analyzed else {
        return 1;
    };
    let mut seen: Vec<usize> = analysis
        .analyze(analyzer, text, stems)
        .into_iter()
        .map(|token| token.position)
        .collect();
    seen.dedup();
    u64::try_from(seen.len()).unwrap_or(u64::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_oldest_classical_era_ranks_highest_and_a_later_era_ranks_zero() {
        assert_eq!(era_rank("jahili"), 8);
        assert_eq!(era_rank("mamluki"), 1);
        assert_eq!(era_rank("hadith"), 0);
    }

    #[test]
    fn a_name_length_counts_its_positions_and_not_its_stacked_tokens() {
        use tantivy::schema::document::Value as _;

        let (_, fields) = crate::schema::poets_schema();
        let analysis = Analysis::load().expect("analysis");
        let poet = Poet {
            name: "ابن زيدون".into(),
            source: PoetSource::default(),
            ..Poet::default()
        };
        let document = poet_document(&fields, &poet, &analysis, &crate::dictionary::NoDictionary);
        let length = |field| document.get_first(field).and_then(|value| value.as_u64());
        assert_eq!(length(fields.lengths[2].1), Some(2));
        assert_eq!(length(fields.lengths[0].1), Some(2));
        assert_eq!(fields.lengths[2].0.field, fields.name_autocomplete.field);
    }

    #[test]
    fn a_poem_carries_its_english_text_in_the_english_fields_and_its_verses_in_the_source() {
        use tantivy::schema::document::Value as _;

        let (_, fields) = crate::schema::poems_schema();
        let analysis = Analysis::load().expect("analysis");
        let poem = Poem {
            title_en: "Weeping Ruins".into(),
            poet_name_en: "Imru al-Qais".into(),
            source: PoemSource {
                content_en: "Halt, friends*let us weep".into(),
                ..PoemSource::default()
            },
            ..Poem::default()
        };
        let document = poem_document(&fields, &poem, &analysis, &crate::dictionary::NoDictionary);
        let tokens = |field: TextField| -> Vec<String> {
            document
                .get_first(field.field)
                .and_then(|value| {
                    value
                        .as_pre_tokenized_text()
                        .map(|text| text.tokens.clone())
                })
                .map(|tokens| tokens.into_iter().map(|token| token.text).collect())
                .unwrap_or_default()
        };
        assert_eq!(tokens(fields.title_en), vec!["weep", "ruin"]);
        assert_eq!(
            tokens(fields.content_en),
            vec!["halt", "friend", "let", "us", "weep"]
        );
        assert_eq!(tokens(fields.poet_name_en), vec!["imru", "al", "qai"]);
        let source = document
            .get_first(fields.source)
            .and_then(|value| value.as_str().map(str::to_owned))
            .unwrap_or_default();
        assert!(source.contains("\"contentEn\":\"Halt, friends*let us weep\""));
        let arabic_only = poem_document(
            &fields,
            &Poem::default(),
            &analysis,
            &crate::dictionary::NoDictionary,
        );
        let arabic_source = arabic_only
            .get_first(fields.source)
            .and_then(|value| value.as_str().map(str::to_owned))
            .unwrap_or_default();
        assert!(!arabic_source.contains("contentEn"));
    }
}
