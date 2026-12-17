use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use utoipa::openapi::Schema;

use crate::database::StoreError;
use crate::features::poets::types::PoetRef;
use crate::features::taxonomies::types::{Term, TermStats};

fn verse_list() -> utoipa::openapi::schema::Array {
    use utoipa::openapi::RefOr;
    use utoipa::openapi::schema::ArrayBuilder;

    ArrayBuilder::new()
        .description(Some(
            "The text in order, one entry per verse, with diacritics as transmitted. An entry holds the two parts (hemistichs) of an amudi verse, one part for an unsplit verse (a free-verse line, a stanza's closing line, or a part stored alone), or more parts where the source stored them so.",
        ))
        .items(RefOr::T(Schema::Array(verse_parts())))
        .build()
}

fn verse_parts() -> utoipa::openapi::schema::Array {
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
pub struct PoemSummary {
    /// The poem's title, without diacritics. Most poems are titled by their first part.
    #[schema(example = "أمن أم أوفى دمنة لم تكلم")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "gnNg")]
    pub slug: String,
    /// The poet.
    pub poet: PoetRef,
    /// The poem's meter.
    pub meter: Term,
    /// The poem's era, which is its poet's. Included in `relatedPoems`, left out in `GET /poems` lists.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub era: Option<Term>,
}

#[derive(Serialize, ToSchema)]
pub struct PoemRef {
    /// The poem's title, without diacritics. Most poems are titled by their first part.
    #[schema(example = "صرمت جديد حبالها أسماء")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "wAJE")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct VariantSummary {
    /// The poem's title, without diacritics. Most poems are titled by their first part.
    #[schema(example = "أمن أم أوفى دمنة لم تكلم")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "wOvI")]
    pub slug: String,
    /// Number of verses as stored in this variant, counted like `verseCount` on a poem.
    #[schema(example = 68)]
    pub verse_count: i32,
    /// Where this variant comes from: its narration, edition, or vocalizer. Left out when it is not known.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false, example = "رواية الأنباري، بضبط فيصل المنصور")]
    pub variant_source: Option<String>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Poem {
    /// The poem's title, without diacritics. Most poems are titled by their first part.
    #[schema(example = "أمن أم أوفى دمنة لم تكلم")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "gnNg")]
    pub slug: String,
    #[schema(schema_with = verse_list)]
    pub verses: Vec<Vec<String>>,
    /// Number of verses, equal to the length of `verses`.
    #[schema(example = 70)]
    pub verse_count: i32,
    /// The first three parts joined by ` * `.
    pub preview: String,
    /// Every word of the text in order, separated by commas.
    pub keywords: String,
    /// The poet.
    pub poet: PoetRef,
    /// The poem's era, which is its poet's.
    pub era: Term,
    /// The poem's meter.
    pub meter: Term,
    /// The poem's theme.
    pub theme: Term,
    /// The poem's rhyme letter.
    pub rhyme: Term,
    /// The poem type.
    pub poem_type: Term,
    /// Where this variant comes from: its narration, edition, or vocalizer. Left out when it is not known.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false, example = "رواية الأنباري، بضبط فيصل المنصور")]
    pub variant_source: Option<String>,
    /// The poet's previous poem in the order of `GET /poems?poet=`, primary poems only. Left out for the poet's first poem.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub previous_poem: Option<PoemRef>,
    /// The poet's next poem in the order of `GET /poems?poet=`, primary poems only. Left out for the poet's last poem.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub next_poem: Option<PoemRef>,
    /// Present when this poem is a variant: the primary poem it belongs to.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub variant_of: Option<PoemRef>,
    /// The poem's other variants, the primary poem first. For a primary poem these are its variants; for a variant, the primary poem and the other variants. Empty when the poem has no variant.
    pub variants: Vec<VariantSummary>,
    /// Up to 10 related poems, precomputed. Only primary amudi poems of a known meter, by a named poet of the jahili through mamluki eras, are suggested.
    pub related_poems: Vec<PoemSummary>,
    /// Present only when the text is a translation: the locale, the translator, and the Arabic original.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<PoemTranslation>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoemTranslation {
    /// The locale of the text, as passed in `locale`.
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

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TotalCount {
    /// Number of poems, primary poems only.
    #[schema(example = 342432)]
    pub total_count: i32,
}

#[derive(Serialize, ToSchema)]
pub struct Facets {
    /// The poet's meters with poem counts under the rhyme and theme filters.
    pub meters: Vec<TermStats>,
    /// The poet's rhymes with poem counts under the meter and theme filters.
    pub rhymes: Vec<TermStats>,
    /// The poet's themes with poem counts under the meter and rhyme filters.
    pub themes: Vec<TermStats>,
}

#[derive(Default, Debug, Clone, PartialEq)]
pub struct PoemFilters {
    pub poets: Vec<String>,
    pub eras: Vec<String>,
    pub themes: Vec<String>,
    pub meters: Vec<String>,
    pub rhymes: Vec<String>,
    pub collections: Vec<String>,
    pub poem_types: Vec<String>,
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

impl PoemFilters {
    pub fn slugs_of(&self, filter: Filter) -> &Vec<String> {
        match filter {
            Filter::Poet => &self.poets,
            Filter::Era => &self.eras,
            Filter::Meter => &self.meters,
            Filter::Theme => &self.themes,
            Filter::Rhyme => &self.rhymes,
            Filter::Collection => &self.collections,
        }
    }
}

pub struct VariantRow {
    pub id: i32,
    pub title: String,
    pub slug: String,
    pub verse_count: i32,
    pub variant_source: Option<String>,
}

pub struct PoemRow {
    pub title: String,
    pub verse_count: i32,
    pub variant_source: Option<String>,
    pub variant_of_id: Option<i32>,
    pub poet: PoetRef,
    pub era: Term,
    pub meter: Term,
    pub theme: Term,
    pub rhyme: Term,
    pub poem_type: Term,
    pub verses: Vec<String>,
    pub previous_poem: Option<PoemRef>,
    pub next_poem: Option<PoemRef>,
    pub variants: Vec<VariantRow>,
    pub related_poems: Vec<PoemSummary>,
}

pub struct RandomPoemRow {
    pub poet_name: String,
    pub verses: Vec<String>,
    pub slug: String,
}

#[derive(Debug, thiserror::Error)]
pub enum PoemError {
    #[error("the poet filter names a hidden or unknown poet")]
    PoetHidden,
    #[error("the poem has no verses")]
    MissingVerses,
    #[error("no random poem has a share text")]
    NoRandomPoem,
    #[error(transparent)]
    Store(#[from] StoreError),
}

pub struct ParsedVerses {
    pub verses: Vec<Vec<String>>,
    pub preview: String,
    pub keywords: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum RandomPoemOption {
    Slug,
    ShareText,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn variant(variant_source: Option<&str>) -> serde_json::Value {
        serde_json::to_value(VariantSummary {
            title: "Title".into(),
            slug: "abcd".into(),
            verse_count: 1,
            variant_source: variant_source.map(String::from),
        })
        .expect("json")
    }

    #[test]
    fn a_variant_without_a_variant_source_leaves_the_field_out() {
        assert!(variant(None).get("variantSource").is_none());
    }

    #[test]
    fn a_variant_with_a_variant_source_names_it() {
        assert_eq!(variant(Some("مصدر"))["variantSource"], "مصدر");
    }
}
