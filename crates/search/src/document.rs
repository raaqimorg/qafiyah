use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use tantivy::TantivyDocument;
use tantivy::tokenizer::{PreTokenizedString, Token as TantivyToken};

use crate::analysis::{Analysis, Analyzer};
use crate::dictionary::DictionaryStems;
use crate::schema::{Analyzed, PoemFields, PoetFields, PositionCount, TextField};
use crate::spans::encode as encode_spans;

const WHOLE_VALUE_MAX_CHARACTERS: usize = 256;

pub const CLASSICAL_ERA_SLUGS: [&str; 8] = [
    "jahili", "islami", "umawi", "abbasi", "andalusi", "fatimi", "ayyubi", "mamluki",
];

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct StoredPoem {
    pub slug: String,
    pub title: String,
    pub content: String,
    pub poet_name: String,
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
pub struct IndexedPoem {
    pub id: i64,
    pub title: String,
    pub poet_name: String,
    pub theme_slug: String,
    pub rhyme_slug: String,
    pub poem_type_slug: String,
    pub collection_slug: String,
    pub collection_name: String,
    pub poet_poem_count: i64,
    pub primary_id: i64,
    pub is_primary: bool,
    pub viewer_count: Option<i64>,
    pub title_en: String,
    pub poet_name_en: String,
    pub stored: StoredPoem,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct StoredPoet {
    pub id: i64,
    pub slug: String,
    pub name: String,
    pub name_sort: String,
    pub era_name: String,
    pub era_slug: String,
    pub poem_count: i64,
}

#[derive(Clone, Debug, Default)]
pub struct IndexedPoet {
    pub name: String,
    pub nickname: String,
    pub name_en: String,
    pub nickname_en: String,
    pub stored: StoredPoet,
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
) -> Vec<(usize, usize)> {
    let (tokens, spans): (Vec<TantivyToken>, Vec<(usize, usize)>) = match field.analyzed {
        Analyzed::Text(analyzer) => {
            let (tokens, spans) = analysis.analyze_with_spans(analyzer, text, stems);
            let tokens = tokens
                .into_iter()
                .map(|token| TantivyToken {
                    offset_from: token.start_byte,
                    offset_to: token.end_byte,
                    position: token.position,
                    text: token.text,
                    position_length: 1,
                })
                .collect();
            (tokens, spans)
        }
        Analyzed::WholeValue(normalizer) => {
            if text.chars().count() > WHOLE_VALUE_MAX_CHARACTERS {
                return Vec::new();
            }
            let token = TantivyToken {
                offset_from: 0,
                offset_to: text.len(),
                position: 0,
                text: analysis.normalize(normalizer, text),
                position_length: 1,
            };
            (vec![token], Vec::new())
        }
    };
    document.add_pre_tokenized_text(
        field.field,
        PreTokenizedString {
            text: text.to_owned(),
            tokens,
        },
    );
    spans
}

pub fn poem_document(
    fields: &PoemFields,
    poem: &IndexedPoem,
    analysis: &Analysis,
    stems: &dyn DictionaryStems,
) -> TantivyDocument {
    let mut document = TantivyDocument::default();
    document.add_i64(fields.id, poem.id);
    document.add_i64(fields.primary_id, poem.primary_id);
    document.add_bool(fields.is_primary, poem.is_primary);
    document.add_i64(fields.viewer_count, poem.viewer_count.unwrap_or(0));
    document.add_u64(fields.era_rank, era_rank(&poem.stored.era_slug));
    document.add_i64(fields.poet_poem_count, poem.poet_poem_count);
    for (field, value) in [
        (fields.poet_slug, &poem.stored.poet_slug),
        (fields.era_slug, &poem.stored.era_slug),
        (fields.meter_slug, &poem.stored.meter_slug),
        (fields.theme_slug, &poem.theme_slug),
        (fields.rhyme_slug, &poem.rhyme_slug),
        (fields.poem_type_slug, &poem.poem_type_slug),
        (fields.collection_slug, &poem.collection_slug),
    ] {
        document.add_text(field, value);
    }
    for field in [
        fields.title,
        fields.title_hamza_kept,
        fields.title_hamza_spelled,
        fields.title_exact,
        fields.title_stemmed,
    ] {
        add_text(&mut document, field, &poem.title, analysis, stems);
    }
    let mut content_spans = HashMap::new();
    for field in [
        fields.content,
        fields.content_hamza_kept,
        fields.content_hamza_spelled,
        fields.content_stemmed,
    ] {
        let spans = add_text(&mut document, field, &poem.stored.content, analysis, stems);
        if let Analyzed::Text(analyzer) = field.analyzed {
            content_spans.insert(analyzer, spans);
        }
    }
    for field in [
        fields.poet_name,
        fields.poet_name_stemmed,
        fields.poet_name_name_normalized,
        fields.poet_name_compact,
    ] {
        add_text(&mut document, field, &poem.poet_name, analysis, stems);
    }
    for field in [fields.collection_name, fields.collection_name_stemmed] {
        add_text(&mut document, field, &poem.collection_name, analysis, stems);
    }
    for (field, text) in [
        (fields.title_en, &poem.title_en),
        (fields.poet_name_en, &poem.poet_name_en),
    ] {
        add_text(&mut document, field, text, analysis, stems);
    }
    let content_en_spans = add_text(
        &mut document,
        fields.content_en,
        &poem.stored.content_en,
        analysis,
        stems,
    );

    for PositionCount { text, count } in fields.position_counts {
        document.add_u64(
            count,
            position_count(text, &poem.poet_name, analysis, stems),
        );
    }
    let mut spans_of = |analyzer: Analyzer, text: &str| {
        content_spans
            .remove(&analyzer)
            .unwrap_or_else(|| analysis.token_spans(analyzer, text))
    };
    let normalized = spans_of(Analyzer::Normalized, &poem.stored.content);
    for (field, analyzer) in [
        (fields.content_stemmed_spans, Analyzer::Stemmed),
        (fields.content_hamza_kept_spans, Analyzer::HamzaKept),
    ] {
        let own = spans_of(analyzer, &poem.stored.content);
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
        &encode_spans(&match fields.content_en.analyzed {
            Analyzed::Text(Analyzer::EnglishStemmed) => content_en_spans,
            Analyzed::Text(_) | Analyzed::WholeValue(_) => {
                analysis.token_spans(Analyzer::EnglishStemmed, &poem.stored.content_en)
            }
        }),
    );
    document.add_text(
        fields.stored,
        serde_json::to_string(&poem.stored).unwrap_or_default(),
    );
    document
}

pub fn poet_document(
    fields: &PoetFields,
    poet: &IndexedPoet,
    analysis: &Analysis,
    stems: &dyn DictionaryStems,
) -> TantivyDocument {
    let mut document = TantivyDocument::default();
    document.add_i64(fields.id, poet.stored.id);
    document.add_i64(fields.poem_count, poet.stored.poem_count);
    document.add_text(fields.name_sort, &poet.stored.name_sort);
    document.add_text(fields.era_slug, &poet.stored.era_slug);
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
    for PositionCount { text, count } in fields.position_counts {
        let value = if text.field == fields.nickname.field
            || text.field == fields.nickname_stemmed.field
            || text.field == fields.nickname_autocomplete.field
        {
            &poet.nickname
        } else {
            &poet.name
        };
        document.add_u64(count, position_count(text, value, analysis, stems));
    }
    document.add_text(
        fields.stored,
        serde_json::to_string(&poet.stored).unwrap_or_default(),
    );
    document
}

fn position_count(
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
    fn a_name_position_count_counts_its_positions_and_not_its_stacked_tokens() {
        use tantivy::schema::document::Value as _;

        let (_, fields) = crate::schema::poets_schema();
        let analysis = Analysis::load().expect("analysis");
        let poet = IndexedPoet {
            name: "ابن زيدون".into(),
            stored: StoredPoet::default(),
            ..IndexedPoet::default()
        };
        let document = poet_document(&fields, &poet, &analysis, &crate::dictionary::NoDictionary);
        let position_count = |field| document.get_first(field).and_then(|value| value.as_u64());
        assert_eq!(position_count(fields.position_counts[2].count), Some(2));
        assert_eq!(position_count(fields.position_counts[0].count), Some(2));
        assert_eq!(
            fields.position_counts[2].text.field,
            fields.name_autocomplete.field
        );
    }

    #[test]
    fn a_poem_carries_its_english_text_in_the_english_fields_and_its_verses_in_the_stored_field() {
        use tantivy::schema::document::Value as _;

        let (_, fields) = crate::schema::poems_schema();
        let analysis = Analysis::load().expect("analysis");
        let poem = IndexedPoem {
            title_en: "Weeping Ruins".into(),
            poet_name_en: "Imru al-Qais".into(),
            stored: StoredPoem {
                content_en: "Halt, friends*let us weep".into(),
                ..StoredPoem::default()
            },
            ..IndexedPoem::default()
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
        let stored = document
            .get_first(fields.stored)
            .and_then(|value| value.as_str().map(str::to_owned))
            .unwrap_or_default();
        assert!(stored.contains("\"content_en\":\"Halt, friends*let us weep\""));
        let arabic_only = poem_document(
            &fields,
            &IndexedPoem::default(),
            &analysis,
            &crate::dictionary::NoDictionary,
        );
        let arabic_stored = arabic_only
            .get_first(fields.stored)
            .and_then(|value| value.as_str().map(str::to_owned))
            .unwrap_or_default();
        assert!(!arabic_stored.contains("content_en"));
    }
}
