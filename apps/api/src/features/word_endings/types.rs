use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::features::translations::types::{Locale, WordEndingTranslation};
use crate::http::pagination::IdCursor;

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WordEndingSummary {
    /// The word ending: one to four Arabic letters, without diacritics.
    #[schema(example = "ا")]
    pub ending: String,
    /// The word ending's slug, for `GET /word-endings/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "zHmY")]
    pub slug: String,
    /// Number of words in the catalog's poems that end with these letters. At least 10, since a word ending with fewer words has no page.
    #[schema(example = 72501)]
    pub word_count: u32,
    /// Present only when the text is a translation: the locale, a label, and a description.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<WordEndingTranslation>,
}

#[derive(Serialize, ToSchema)]
pub struct WordEndingSitemapEntry {
    /// The word ending's slug, for `GET /word-endings/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "zHmY")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WordEnding {
    /// The word ending: one to four Arabic letters, without diacritics.
    #[schema(example = "ا")]
    pub ending: String,
    /// The word ending's slug.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "zHmY")]
    pub slug: String,
    /// Number of words that end with these letters.
    #[schema(example = 72501)]
    pub word_count: u32,
    /// The shorter word endings inside this one, shortest first. Empty for a one-letter word ending.
    pub shorter: Vec<WordEndingSummary>,
    /// The word endings one letter longer that have a page, most words first.
    pub longer: Vec<WordEndingSummary>,
    /// Present only when the text is a translation: the locale, a label, and a description.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<WordEndingTranslation>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WordEndingWord {
    /// The word, without diacritics. A form with an attached particle or article counts as its base word.
    #[schema(example = "أنا")]
    pub word: String,
    /// Number of times the word appears in the verses of the catalog's poems.
    #[schema(example = 71427)]
    pub use_count: u32,
    /// Number of times the word is the last word of a verse.
    #[schema(example = 3534)]
    pub final_use_count: u32,
    /// The word's meaning in the locale passed in `locale`, when one is known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meaning: Option<String>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct ListWordsQuery {
    /// The `nextCursor` or `previousCursor` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    pub cursor: Option<IdCursor>,
    /// A locale from GET /locales, for each word's meaning in that locale. The words stay Arabic. The `Content-Language` header names the locale returned.
    #[param(inline, example = "en")]
    pub locale: Option<Locale>,
}
