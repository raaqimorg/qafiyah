use serde::Serialize;
use utoipa::ToSchema;

use crate::translations::types::EndingTranslation;

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct WordEndingItem {
    /// The ending: one to four Arabic letters, without tashkeel.
    #[schema(example = "ا")]
    pub ending: String,
    /// The ending's slug, for `GET /words/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "zHmY")]
    pub slug: String,
    /// Number of words in the catalog's poems that end with these letters. At least 10, since an ending with fewer words has no page.
    #[schema(example = 72501)]
    pub words_count: u32,
    /// Present only when the text is a translation: the language, a label, and a description.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<EndingTranslation>,
}

#[derive(Serialize, ToSchema)]
pub struct WordEndingSlugEntry {
    /// The ending's slug, for `GET /words/{slug}`.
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
    /// Present only when the text is a translation: the language, a label, and a description.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<EndingTranslation>,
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
    /// The word's meaning in the language passed in `locale`, when one is known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gloss: Option<String>,
}

impl From<WordEnding> for WordEndingItem {
    fn from(ending: WordEnding) -> Self {
        WordEndingItem {
            ending: ending.ending,
            slug: ending.slug,
            words_count: ending.words_count.cast_unsigned(),
            translation: None,
        }
    }
}

impl From<WordEndingWord> for WordEndingWordItem {
    fn from(word: WordEndingWord) -> Self {
        WordEndingWordItem {
            word: word.word,
            uses: word.uses.cast_unsigned(),
            final_uses: word.final_uses.cast_unsigned(),
            gloss: None,
        }
    }
}

pub struct WordEnding {
    pub ending: String,
    pub slug: String,
    pub words_count: i32,
}

pub struct WordEndingWord {
    pub rank: i32,
    pub word: String,
    pub uses: i32,
    pub final_uses: i32,
}
