use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use utoipa::openapi::Schema;

use crate::database::StoreError;
use crate::poets::types::{PoetBrief, PoetRef};
use crate::taxonomies::types::{
    EraRef, MeterRef, PoemCountStats, PoemTypeRef, RhymeRef, Term, TermCount, ThemeRef,
};
use crate::translations::types::PoemTranslation;

fn verse_list() -> utoipa::openapi::schema::Array {
    use utoipa::openapi::RefOr;
    use utoipa::openapi::schema::ArrayBuilder;

    ArrayBuilder::new()
        .description(Some(
            "The text in order, one entry per stored line, with diacritics as transmitted. An entry holds the two halves (hemistichs) of a classical verse, or one part for a single line (a free-verse line, a stanza's closing line, a half-line stored alone), or more parts where the source stored them so.",
        ))
        .items(RefOr::T(Schema::Array(verse_line())))
        .build()
}

fn verse_line() -> utoipa::openapi::schema::Array {
    use utoipa::openapi::RefOr;
    use utoipa::openapi::schema::{ArrayBuilder, ObjectBuilder, Type};

    ArrayBuilder::new()
        .items(RefOr::T(Schema::Object(
            ObjectBuilder::new().schema_type(Type::String).build(),
        )))
        .min_items(Some(1))
        .build()
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoemListItem {
    /// The poem's title, without diacritics. Most poems are titled by their opening half-line.
    #[schema(example = "أمن أم أوفى دمنة لم تكلم")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "gnNg")]
    pub slug: String,
    /// The poet.
    pub poet: PoetRef,
    /// The poem's meter.
    pub meter: MeterRef,
    /// The poem's era, which is its poet's. Included in `relatedPoems`, left out in `GET /poems` lists.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub era: Option<EraRef>,
}

#[derive(Serialize, ToSchema)]
pub struct PoemNavRef {
    /// The poem's title, without diacritics. Most poems are titled by their opening half-line.
    #[schema(example = "صرمت جديد حبالها أسماء")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "wAJE")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoemRecensionRef {
    /// The poem's title, without diacritics. Most poems are titled by their opening half-line.
    #[schema(example = "أمن أم أوفى دمنة لم تكلم")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "wOvI")]
    pub slug: String,
    /// Number of verses as stored in this reading, counted like `verseCount` on a poem.
    #[schema(example = 68)]
    pub verse_count: i32,
    /// Where this reading comes from: its narration, edition, or vocalizer. Left out when it is not known.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false, example = "رواية الأنباري، بضبط فيصل المنصور")]
    pub source: Option<String>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoemDetail {
    /// The poem's title, without diacritics. Most poems are titled by their opening half-line.
    #[schema(example = "أمن أم أوفى دمنة لم تكلم")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "gnNg")]
    pub slug: String,
    #[schema(schema_with = verse_list)]
    pub verses: Vec<Vec<String>>,
    /// Number of stored lines, equal to the length of `verses`.
    #[schema(example = 70)]
    pub verse_count: i32,
    /// The first three half-lines joined by ` * `.
    pub sample: String,
    /// Every word of the text in order, separated by commas.
    pub keywords: String,
    /// The poet.
    pub poet: PoetRef,
    /// The poem's era, which is its poet's.
    pub era: EraRef,
    /// The poem's meter.
    pub meter: MeterRef,
    /// The poem's theme.
    pub theme: ThemeRef,
    /// The poem's rhyme letter.
    pub rhyme: RhymeRef,
    /// The poem's verse form.
    pub poem_type: PoemTypeRef,
    /// Where this reading comes from: its narration, edition, or vocalizer. Left out when it is not known.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false, example = "رواية الأنباري، بضبط فيصل المنصور")]
    pub source: Option<String>,
    /// The poet's previous poem in the order of `GET /poems?poet=`, primary readings only. Left out for the poet's first poem.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub prev: Option<PoemNavRef>,
    /// The poet's next poem in the order of `GET /poems?poet=`, primary readings only. Left out for the poet's last poem.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub next: Option<PoemNavRef>,
    /// Present when this poem is an alternate reading: the primary reading it belongs to.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub recension_of: Option<PoemNavRef>,
    /// The poem's other readings, the primary first. For a primary these are its alternate readings; for an alternate reading, the primary and its siblings. Empty when the poem has one reading.
    pub recensions: Vec<PoemRecensionRef>,
    /// Up to 10 related poems, precomputed. Only primary amudi poems of a known meter, by a named poet of the jahili through mamluki eras, are suggested.
    pub related_poems: Vec<PoemListItem>,
    /// Present only when the text is a translation: the language, the translator, and the Arabic original.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<PoemTranslationInfo>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoemTranslationInfo {
    /// The language of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// Who or what made the translation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translator: Option<String>,
    /// Where the translation comes from.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    /// The Arabic original.
    pub original: PoemOriginal,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoemOriginal {
    /// The poem's title in Arabic.
    #[schema(example = "قفا نبك")]
    pub title: String,
    /// The poet's name in Arabic.
    #[schema(example = "امرؤ القيس")]
    pub poet_name: String,
}

impl From<PoemTranslation> for PoemTranslationInfo {
    fn from(translation: PoemTranslation) -> Self {
        PoemTranslationInfo {
            locale: translation.locale,
            translator: translation.translator,
            source: translation.source,
            original: PoemOriginal {
                title: translation.original_title,
                poet_name: translation.original_poet_name,
            },
        }
    }
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TotalCount {
    /// Number of poems, primary readings only.
    #[schema(example = 342432)]
    pub total_count: i32,
}

#[derive(Serialize, ToSchema)]
pub struct PoemFacets {
    /// The poet's meters with poem counts under the rhyme and theme filters.
    pub meters: Vec<PoemCountStats>,
    /// The poet's rhymes with poem counts under the meter and theme filters.
    pub rhymes: Vec<PoemCountStats>,
    /// The poet's themes with poem counts under the meter and rhyme filters.
    pub themes: Vec<PoemCountStats>,
}

impl From<PoemSummary> for PoemListItem {
    fn from(poem: PoemSummary) -> Self {
        PoemListItem {
            title: poem.title,
            slug: poem.slug,
            poet: poem.poet.into(),
            meter: poem.meter.into(),
            era: poem.era.map(Into::into),
        }
    }
}

impl From<PoemLink> for PoemNavRef {
    fn from(poem: PoemLink) -> Self {
        PoemNavRef {
            title: poem.title,
            slug: poem.slug,
        }
    }
}

impl From<RecensionLink> for PoemRecensionRef {
    fn from(poem: RecensionLink) -> Self {
        PoemRecensionRef {
            title: poem.title,
            slug: poem.slug,
            verse_count: poem.verse_count,
            source: poem.source,
        }
    }
}

impl From<Poem> for PoemDetail {
    fn from(poem: Poem) -> Self {
        PoemDetail {
            title: poem.title,
            slug: poem.slug,
            verses: poem.verses,
            verse_count: poem.verse_count,
            sample: poem.sample,
            keywords: poem.keywords,
            poet: poem.poet.into(),
            era: poem.era.into(),
            meter: poem.meter.into(),
            theme: poem.theme.into(),
            rhyme: poem.rhyme.into(),
            poem_type: poem.poem_type.into(),
            source: poem.source,
            prev: poem.prev.map(Into::into),
            next: poem.next.map(Into::into),
            recension_of: poem.recension_of.map(Into::into),
            recensions: poem.recensions.into_iter().map(Into::into).collect(),
            related_poems: poem.related.into_iter().map(Into::into).collect(),
            translation: None,
        }
    }
}

impl From<FacetCounts> for PoemFacets {
    fn from(counts: FacetCounts) -> Self {
        PoemFacets {
            meters: counts.meters.into_iter().map(Into::into).collect(),
            rhymes: counts.rhymes.into_iter().map(Into::into).collect(),
            themes: counts.themes.into_iter().map(Into::into).collect(),
        }
    }
}

pub struct PoemSummary {
    pub title: String,
    pub slug: String,
    pub poet: PoetBrief,
    pub meter: Term,
    pub era: Option<Term>,
}

pub struct PoemLink {
    pub title: String,
    pub slug: String,
}

pub struct RecensionLink {
    pub title: String,
    pub slug: String,
    pub verse_count: i32,
    pub source: Option<String>,
}

pub struct Poem {
    pub title: String,
    pub slug: String,
    pub verses: Vec<Vec<String>>,
    pub verse_count: i32,
    pub sample: String,
    pub keywords: String,
    pub poet: PoetBrief,
    pub era: Term,
    pub meter: Term,
    pub theme: Term,
    pub rhyme: Term,
    pub poem_type: Term,
    pub source: Option<String>,
    pub prev: Option<PoemLink>,
    pub next: Option<PoemLink>,
    pub recension_of: Option<PoemLink>,
    pub recensions: Vec<RecensionLink>,
    pub related: Vec<PoemSummary>,
}

#[derive(Default)]
pub struct Facets {
    pub poet: Vec<String>,
    pub era: Vec<String>,
    pub theme: Vec<String>,
    pub meter: Vec<String>,
    pub rhyme: Vec<String>,
    pub collection: Vec<String>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Filter {
    Poet,
    Era,
    Meter,
    Theme,
    Rhyme,
    Collection,
}

impl Filter {
    pub const ALL: [Filter; 6] = [
        Filter::Poet,
        Filter::Era,
        Filter::Meter,
        Filter::Theme,
        Filter::Rhyme,
        Filter::Collection,
    ];
}

impl Facets {
    pub fn values(&self, filter: Filter) -> &Vec<String> {
        match filter {
            Filter::Poet => &self.poet,
            Filter::Era => &self.era,
            Filter::Meter => &self.meter,
            Filter::Theme => &self.theme,
            Filter::Rhyme => &self.rhyme,
            Filter::Collection => &self.collection,
        }
    }
}

pub struct FacetCounts {
    pub meters: Vec<TermCount>,
    pub rhymes: Vec<TermCount>,
    pub themes: Vec<TermCount>,
}

pub struct Recension {
    pub id: i32,
    pub title: String,
    pub slug: String,
    pub verse_count: i32,
    pub source: Option<String>,
}

pub struct PoemRecord {
    pub title: String,
    pub verse_count: i32,
    pub source: Option<String>,
    pub recension_of_id: Option<i32>,
    pub poet: PoetBrief,
    pub era: Term,
    pub meter: Term,
    pub theme: Term,
    pub rhyme: Term,
    pub poem_type: Term,
    pub lines: Vec<String>,
    pub prev: Option<PoemLink>,
    pub next: Option<PoemLink>,
    pub family: Vec<Recension>,
    pub related: Vec<PoemSummary>,
}

pub struct RandomPoem {
    pub poet_name: String,
    pub lines: Vec<String>,
    pub slug: String,
}

#[derive(Debug, thiserror::Error)]
pub enum PoemError {
    #[error("the poet filter names no shown poet")]
    PoetHidden,
    #[error("the poem has no verses")]
    MissingVerses,
    #[error("no random poem could be excerpted")]
    NoRandomPoem,
    #[error(transparent)]
    Store(#[from] StoreError),
}

pub struct ParsedContent {
    pub verses: Vec<Vec<String>>,
    pub sample: String,
    pub keywords: String,
}

pub enum RandomPoemOption {
    Slug,
    Lines,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum RandomPoemOptionParam {
    Slug,
    Lines,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reading(source: Option<&str>) -> serde_json::Value {
        serde_json::to_value(PoemRecensionRef::from(RecensionLink {
            title: "Title".into(),
            slug: "abcd".into(),
            verse_count: 1,
            source: source.map(String::from),
        }))
        .expect("json")
    }

    #[test]
    fn a_reading_without_a_source_leaves_the_field_out() {
        assert!(reading(None).get("source").is_none());
    }

    #[test]
    fn a_reading_with_a_source_names_it() {
        assert_eq!(reading(Some("مصدر"))["source"], "مصدر");
    }
}
