use serde::Serialize;
use utoipa::ToSchema;

use crate::domain::word_endings::{WordEnding, WordEndingWord};

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WordEndingItem {
    /// The ending: one to four Arabic letters, without tashkeel.
    #[schema(example = "ا")]
    pub ending: String,
    /// The ending's slug, for `GET /word-endings/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "zHmY")]
    pub slug: String,
    /// Number of words in the catalog's poems that end with these letters. At least 10, since an ending with fewer words has no page.
    #[schema(example = 72501)]
    pub words_count: u32,
}

#[derive(Serialize, ToSchema)]
pub struct WordEndingSlugEntry {
    /// The ending's slug, for `GET /word-endings/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "zHmY")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WordEndingDetail {
    /// The ending: one to four Arabic letters, without tashkeel.
    #[schema(example = "ا")]
    pub ending: String,
    /// The ending's slug.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "zHmY")]
    pub slug: String,
    /// Number of words that end with these letters.
    #[schema(example = 72501)]
    pub words_count: u32,
    /// The shorter endings inside this one, shortest first. Empty for a one-letter ending.
    pub shorter: Vec<WordEndingItem>,
    /// The endings one letter longer that have a page, most words first.
    pub longer: Vec<WordEndingItem>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WordEndingWordItem {
    /// The word, without tashkeel. A form with an attached particle or article counts as its base word.
    #[schema(example = "أنا")]
    pub word: String,
    /// Number of times the word appears in the verses of the catalog's poems.
    #[schema(example = 71427)]
    pub uses: u32,
    /// Number of times the word is the last word of a verse.
    #[schema(example = 3534)]
    pub final_uses: u32,
}

impl From<WordEnding> for WordEndingItem {
    fn from(ending: WordEnding) -> Self {
        WordEndingItem {
            ending: ending.ending,
            slug: ending.slug,
            words_count: ending.words_count.cast_unsigned(),
        }
    }
}

impl From<WordEndingWord> for WordEndingWordItem {
    fn from(word: WordEndingWord) -> Self {
        WordEndingWordItem {
            word: word.word,
            uses: word.uses.cast_unsigned(),
            final_uses: word.final_uses.cast_unsigned(),
        }
    }
}
