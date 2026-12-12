use serde::Serialize;
use utoipa::ToSchema;

use crate::domain::poems::parse_poem_rows;
use crate::domain::translations::{
    GlossedWord, Label, LocaleCounts, SlugLocales, TranslatedEnding, TranslatedFeeling,
    TranslatedPoem, TranslatedPoemItem, TranslatedPoet, TranslatedPoetItem, TranslatedTerm,
    TranslatedVerse,
};

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TranslationCounts {
    /// Number of translated poems that have a page in this language.
    #[schema(example = 120)]
    pub poems: u32,
    /// Number of translated poets that have a page in this language.
    #[schema(example = 12)]
    pub poets: u32,
    /// Number of meters that have a page in this language.
    #[schema(example = 8)]
    pub meters: u32,
    /// Number of rhymes that have a page in this language.
    #[schema(example = 10)]
    pub rhymes: u32,
    /// Number of themes that have a page in this language.
    #[schema(example = 6)]
    pub themes: u32,
    /// Number of collections that have a page in this language.
    #[schema(example = 1)]
    pub collections: u32,
    /// Number of feelings that have a page in this language.
    #[schema(example = 20)]
    pub feelings: u32,
    /// Number of word endings that have a page in this language.
    #[schema(example = 36)]
    pub words: u32,
}

#[derive(Serialize, ToSchema)]
pub struct TranslationLocale {
    /// The language code, also the path segment of its pages, such as `en`.
    #[schema(pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en")]
    pub locale: String,
    /// How many pages of each kind exist in this language.
    pub counts: TranslationCounts,
}

#[derive(Serialize, ToSchema)]
pub struct TranslationAlternates {
    /// The languages, other than Arabic, in which this page has a translation, in code order.
    #[schema(example = json!(["en"]))]
    pub locales: Vec<String>,
}

#[derive(Serialize, ToSchema)]
pub struct TranslatedLabel {
    /// The slug of the Arabic entry, the same in every language.
    #[schema(example = "altawil")]
    pub slug: String,
    /// The name in the requested language.
    #[schema(example = "The Long Meter")]
    pub name: String,
}

#[derive(Serialize, ToSchema)]
pub struct TranslatedPoemRef {
    /// The poem's slug, the same as the Arabic poem's.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "abcd")]
    pub slug: String,
    /// The poem's title in the requested language.
    #[schema(example = "The Ode of Zuhayr")]
    pub title: String,
}

#[derive(Serialize, ToSchema)]
pub struct TranslatedPoemListItem {
    /// The poem's slug, the same as the Arabic poem's.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "abcd")]
    pub slug: String,
    /// The poem's title in the requested language.
    #[schema(example = "The Ode of Zuhayr")]
    pub title: String,
    /// The poem's poet, named in the requested language.
    pub poet: TranslatedLabel,
}

#[derive(Serialize, ToSchema)]
pub struct TranslatedSlugEntry {
    /// The slug, the same as the Arabic entry's.
    #[schema(example = "abcd")]
    pub slug: String,
    /// Every language, other than Arabic, in which this page exists, the requested one included.
    #[schema(example = json!(["en"]))]
    pub locales: Vec<String>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct OriginalPoem {
    /// The Arabic title.
    #[schema(example = "أمن أم أوفى")]
    pub title: String,
    /// The poet's Arabic name.
    #[schema(example = "زهير بن أبي سلمى")]
    pub poet_name: String,
}

#[derive(Serialize, ToSchema)]
pub struct OriginalName {
    /// The Arabic name.
    #[schema(example = "الطويل")]
    pub name: String,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TranslatedPoemDetail {
    /// The language of this translation.
    #[schema(example = "en")]
    pub locale: String,
    /// The poem's slug, the same as the Arabic poem's.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "abcd")]
    pub slug: String,
    /// The translated title.
    #[schema(example = "The Ode of Zuhayr")]
    pub title: String,
    /// The translated verses, each a list of parts in reading order. A verse sits at the same position as the Arabic verse it translates.
    pub verses: Vec<Vec<String>>,
    /// Number of translated verses.
    #[schema(example = 12)]
    pub verse_count: u32,
    /// Number of verses of the Arabic poem. Larger than `verseCount` when only part of the poem is translated.
    #[schema(example = 62)]
    pub original_verse_count: i32,
    /// Who made the translation. Left out for the site's own translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub translator: Option<String>,
    /// Where the translation comes from. Left out when there is no note.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub source: Option<String>,
    /// The poet, named in the requested language.
    pub poet: TranslatedLabel,
    /// The era, left out when it has no translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub era: Option<TranslatedLabel>,
    /// The meter, left out when it has no translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub meter: Option<TranslatedLabel>,
    /// The theme, left out when it has no translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub theme: Option<TranslatedLabel>,
    /// The rhyme, left out when it has no translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub rhyme: Option<TranslatedLabel>,
    /// The verse form, left out when it has no translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub poem_type: Option<TranslatedLabel>,
    /// The Arabic original.
    pub original: OriginalPoem,
    /// Every language, other than Arabic, in which this poem has a page, the requested one included.
    #[schema(example = json!(["en"]))]
    pub locales: Vec<String>,
}

#[derive(Serialize, ToSchema)]
pub struct TranslatedPoetListItem {
    /// The poet's slug, the same as the Arabic poet's.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// The poet's name in the requested language.
    #[schema(example = "Zuhayr ibn Abi Sulma")]
    pub name: String,
    /// The poet's era, left out when it has no translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub era: Option<TranslatedLabel>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TranslatedPoetDetail {
    /// The language of this translation.
    #[schema(example = "en")]
    pub locale: String,
    /// The poet's slug, the same as the Arabic poet's.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// The poet's name in the requested language.
    #[schema(example = "Zuhayr ibn Abi Sulma")]
    pub name: String,
    /// Another name the poet is known by, in the requested language.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub nickname: Option<String>,
    /// A short biography in the requested language.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub bio: Option<String>,
    /// The poet's era, left out when it has no translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub era: Option<TranslatedLabel>,
    /// Number of the poet's poems with a page in this language.
    #[schema(example = 3)]
    pub poems_count: u32,
    /// The Arabic original.
    pub original: OriginalName,
    /// Every language, other than Arabic, in which this poet has a page, the requested one included.
    #[schema(example = json!(["en"]))]
    pub locales: Vec<String>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TranslatedTermItem {
    /// The term's slug, the same as the Arabic term's.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "altawil")]
    pub slug: String,
    /// The term's name in the requested language.
    #[schema(example = "The Long Meter")]
    pub name: String,
    /// A short description in the requested language.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub description: Option<String>,
    /// Number of poems with this term that have a page in this language. At least 1.
    #[schema(example = 14)]
    pub poems_count: u32,
    /// The Arabic original.
    pub original: OriginalName,
    /// Every language, other than Arabic, in which this term has a page, the requested one included.
    #[schema(example = json!(["en"]))]
    pub locales: Vec<String>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TranslatedFeelingItem {
    /// The feeling's slug, the same as the Arabic feeling's.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "alhuzn")]
    pub slug: String,
    /// The feeling's name in the requested language.
    #[schema(example = "Sadness")]
    pub name: String,
    /// A short description in the requested language.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub description: Option<String>,
    /// The slug of the feeling above this one, when that feeling also has a page in this language.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false, pattern = "^[a-z][a-z-]*$")]
    pub parent_slug: Option<String>,
    /// Number of translated verses in this feeling's branch. At least 1.
    #[schema(example = 40)]
    pub verse_count: u32,
    /// The Arabic original.
    pub original: OriginalName,
    /// Every language, other than Arabic, in which this feeling has a page, the requested one included.
    #[schema(example = json!(["en"]))]
    pub locales: Vec<String>,
}

#[derive(Serialize, ToSchema)]
pub struct TranslatedVerseItem {
    /// The translated verse's parts in reading order.
    pub parts: Vec<String>,
    /// The verse's position in its poem, from 1, the same as the Arabic verse's.
    #[schema(example = 3)]
    pub position: i32,
    /// The poem that holds the verse.
    pub poem: TranslatedPoemRef,
    /// The poem's poet, named in the requested language.
    pub poet: TranslatedLabel,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TranslatedEndingItem {
    /// The Arabic ending, one to four letters without tashkeel.
    #[schema(example = "ا")]
    pub ending: String,
    /// The ending's slug, the same as the Arabic ending's.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "zHmY")]
    pub slug: String,
    /// The ending written in the requested language's script, such as `-a`.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub label: Option<String>,
    /// What the ending is, in the requested language.
    #[schema(example = "Words that end with the letter alif.")]
    pub description: String,
    /// Number of words that end with these letters.
    #[schema(example = 72501)]
    pub words_count: u32,
    /// Every language, other than Arabic, in which this ending has a page, the requested one included.
    #[schema(example = json!(["en"]))]
    pub locales: Vec<String>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TranslatedEndingDetail {
    /// The ending.
    #[serde(flatten)]
    pub ending: TranslatedEndingItem,
    /// The shorter endings inside this one that have a page in this language, shortest first.
    pub shorter: Vec<TranslatedEndingItem>,
    /// The endings one letter longer that have a page in this language, most words first.
    pub longer: Vec<TranslatedEndingItem>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GlossedWordItem {
    /// The Arabic word, without tashkeel.
    #[schema(example = "أنا")]
    pub word: String,
    /// Number of times the word appears in the verses of the catalog's poems.
    #[schema(example = 71427)]
    pub uses: u32,
    /// Number of times the word is the last word of a verse.
    #[schema(example = 3534)]
    pub final_uses: u32,
    /// The word's meaning in the requested language. Left out when there is none.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false, example = "I")]
    pub gloss: Option<String>,
}

impl From<LocaleCounts> for TranslationLocale {
    fn from(counts: LocaleCounts) -> Self {
        TranslationLocale {
            locale: counts.locale,
            counts: TranslationCounts {
                poems: counts.poems,
                poets: counts.poets,
                meters: counts.meters,
                rhymes: counts.rhymes,
                themes: counts.themes,
                collections: counts.collections,
                feelings: counts.feelings,
                words: counts.words,
            },
        }
    }
}

impl From<Label> for TranslatedLabel {
    fn from(label: Label) -> Self {
        TranslatedLabel {
            slug: label.slug,
            name: label.name,
        }
    }
}

impl From<TranslatedPoemItem> for TranslatedPoemListItem {
    fn from(poem: TranslatedPoemItem) -> Self {
        TranslatedPoemListItem {
            slug: poem.slug,
            title: poem.title,
            poet: poem.poet.into(),
        }
    }
}

impl From<SlugLocales> for TranslatedSlugEntry {
    fn from(entry: SlugLocales) -> Self {
        TranslatedSlugEntry {
            slug: entry.slug,
            locales: entry.locales,
        }
    }
}

impl TranslatedPoemDetail {
    pub fn new(locale: String, poem: TranslatedPoem) -> Self {
        let verses = parse_poem_rows(&poem.lines).verses;
        TranslatedPoemDetail {
            locale,
            slug: poem.slug,
            title: poem.title,
            verse_count: u32::try_from(verses.len()).unwrap_or(u32::MAX),
            verses,
            original_verse_count: poem.original_verse_count,
            translator: poem.translator,
            source: poem.source,
            poet: poem.poet.into(),
            era: poem.era.map(TranslatedLabel::from),
            meter: poem.meter.map(TranslatedLabel::from),
            theme: poem.theme.map(TranslatedLabel::from),
            rhyme: poem.rhyme.map(TranslatedLabel::from),
            poem_type: poem.poem_type.map(TranslatedLabel::from),
            original: OriginalPoem {
                title: poem.original_title,
                poet_name: poem.original_poet_name,
            },
            locales: poem.locales,
        }
    }
}

impl From<TranslatedPoetItem> for TranslatedPoetListItem {
    fn from(poet: TranslatedPoetItem) -> Self {
        TranslatedPoetListItem {
            slug: poet.slug,
            name: poet.name,
            era: poet.era.map(TranslatedLabel::from),
        }
    }
}

impl TranslatedPoetDetail {
    pub fn new(locale: String, poet: TranslatedPoet) -> Self {
        TranslatedPoetDetail {
            locale,
            slug: poet.slug,
            name: poet.name,
            nickname: poet.nickname,
            bio: poet.bio,
            era: poet.era.map(TranslatedLabel::from),
            poems_count: poet.poems_count,
            original: OriginalName {
                name: poet.original_name,
            },
            locales: poet.locales,
        }
    }
}

impl From<TranslatedTerm> for TranslatedTermItem {
    fn from(term: TranslatedTerm) -> Self {
        TranslatedTermItem {
            slug: term.slug,
            name: term.name,
            description: term.description,
            poems_count: term.poems_count,
            original: OriginalName {
                name: term.original_name,
            },
            locales: term.locales,
        }
    }
}

impl From<TranslatedFeeling> for TranslatedFeelingItem {
    fn from(feeling: TranslatedFeeling) -> Self {
        TranslatedFeelingItem {
            slug: feeling.slug,
            name: feeling.name,
            description: feeling.description,
            parent_slug: feeling.parent_slug,
            verse_count: feeling.verse_count,
            original: OriginalName {
                name: feeling.original_name,
            },
            locales: feeling.locales,
        }
    }
}

impl From<TranslatedVerse> for TranslatedVerseItem {
    fn from(verse: TranslatedVerse) -> Self {
        TranslatedVerseItem {
            parts: verse.content.split('*').map(str::to_string).collect(),
            position: verse.position,
            poem: TranslatedPoemRef {
                slug: verse.poem.slug,
                title: verse.poem.name,
            },
            poet: verse.poet.into(),
        }
    }
}

impl From<TranslatedEnding> for TranslatedEndingItem {
    fn from(ending: TranslatedEnding) -> Self {
        TranslatedEndingItem {
            ending: ending.ending,
            slug: ending.slug,
            label: ending.label,
            description: ending.description,
            words_count: ending.words_count,
            locales: ending.locales,
        }
    }
}

impl From<GlossedWord> for GlossedWordItem {
    fn from(word: GlossedWord) -> Self {
        GlossedWordItem {
            word: word.word,
            uses: word.uses.cast_unsigned(),
            final_uses: word.final_uses.cast_unsigned(),
            gloss: word.gloss,
        }
    }
}
