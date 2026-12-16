use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::http::pagination::{self, Cursor};
use crate::http::response::PageResponse;
use crate::js;
use crate::poets::service::POETS_PER_PAGE;
use crate::poets::types::{PoetBrief, PoetRef};
use crate::search::service::{SEARCH_POEMS_PER_PAGE, SEARCH_POETS_PER_PAGE};
use crate::taxonomies::types::{EraRef, MeterRef, Term};

pub const SEARCH_TYPE_VALUES: [&str; 2] = ["poems", "poets"];
pub const SEARCH_RESULT_WINDOW: u32 = 10000;

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum PoemKind {
    Poem,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum PoetKind {
    Poet,
}

#[derive(Serialize, ToSchema)]
pub struct PoemResult {
    /// Always `poem`.
    #[serde(rename = "type")]
    #[schema(value_type = PoemKind)]
    pub kind: &'static str,
    /// The poem's title, without diacritics. Most poems are titled by their opening half-line.
    #[schema(example = "أمن أم أوفى دمنة لم تكلم")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "gnNg")]
    pub slug: String,
    /// The best-matching verse, its two half-lines joined by `*`, with matched words wrapped in `<mark>`. The opening verse when no verse text matched, as on a title match or when browsing.
    #[schema(example = "<mark>أَََمِنْ أُمِّ أَوْفَى</mark> دِمْنَةٌ لمَ ْتَكَلَّمِ*بحُِوْمَانَةِ الدَّرَّاجِ فَالْمُتَثَلَّمِ")]
    pub snippet: String,
    /// The poet.
    pub poet: PoetRef,
    /// The poem's meter.
    pub meter: MeterRef,
    /// The poem's era, which is its poet's.
    pub era: EraRef,
    /// The raw search score, higher first, comparable only within the poems section of one response. When browsing (no `q`) it only puts the classical eras first: 1.1 for a poem of the jahili through mamluki eras and 1 for any other, or 0 under an era filter.
    #[serde(serialize_with = "js::serialize_number")]
    #[schema(example = 119903610)]
    pub relevance: f64,
}

#[derive(Serialize, ToSchema)]
pub struct PoetResult {
    /// Always `poet`.
    #[serde(rename = "type")]
    #[schema(value_type = PoetKind)]
    pub kind: &'static str,
    /// The poet's name in Arabic.
    #[schema(example = "زهير بن أبي سلمى")]
    pub name: String,
    /// The poet's four-letter, case-sensitive slug, for `GET /poets/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// The poet's era.
    pub era: EraRef,
    /// The raw search score, higher first, comparable only within the poets section of one response. 0 when browsing (no `q`).
    #[serde(serialize_with = "js::serialize_number")]
    #[schema(example = 341.06555)]
    pub relevance: f64,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoetListItem {
    /// The poet's name in Arabic.
    #[schema(example = "زهير بن أبي سلمى")]
    pub name: String,
    /// The poet's four-letter, case-sensitive slug, for `GET /poets/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// Number of the poet's poems, primary readings only.
    #[schema(example = 104)]
    pub poems_count: i64,
}

impl From<PoemHit> for PoemResult {
    fn from(hit: PoemHit) -> Self {
        PoemResult {
            kind: "poem",
            title: hit.title,
            slug: hit.slug,
            snippet: hit.snippet,
            poet: hit.poet.into(),
            meter: hit.meter.into(),
            era: hit.era.into(),
            relevance: hit.relevance,
        }
    }
}

impl From<PoetHit> for PoetResult {
    fn from(hit: PoetHit) -> Self {
        PoetResult {
            kind: "poet",
            name: hit.name,
            slug: hit.slug,
            era: hit.era.into(),
            relevance: hit.relevance,
        }
    }
}

impl From<PoetListing> for PoetListItem {
    fn from(poet: PoetListing) -> Self {
        PoetListItem {
            name: poet.name,
            slug: poet.slug,
            poems_count: poet.poems_count,
        }
    }
}

pub struct PoemHit {
    pub title: String,
    pub slug: String,
    pub snippet: String,
    pub poet: PoetBrief,
    pub meter: Term,
    pub era: Term,
    pub relevance: f64,
}

pub struct PoetHit {
    pub name: String,
    pub slug: String,
    pub era: Term,
    pub relevance: f64,
}

pub struct PoetListing {
    pub name: String,
    pub slug: String,
    pub poems_count: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct PoemSearchParams {
    pub q: String,
    pub offset: u32,
    pub page_size: u32,
    pub poet_slugs: Vec<String>,
    pub era_slugs: Vec<String>,
    pub meter_slugs: Vec<String>,
    pub theme_slugs: Vec<String>,
    pub rhyme_slugs: Vec<String>,
    pub poem_type_slugs: Vec<String>,
    pub collection_slugs: Vec<String>,
    pub exact: bool,
    pub english: bool,
}

impl Default for PoemSearchParams {
    fn default() -> Self {
        Self {
            q: String::new(),
            offset: 0,
            page_size: SEARCH_POEMS_PER_PAGE,
            poet_slugs: Vec::new(),
            era_slugs: Vec::new(),
            meter_slugs: Vec::new(),
            theme_slugs: Vec::new(),
            rhyme_slugs: Vec::new(),
            poem_type_slugs: Vec::new(),
            collection_slugs: Vec::new(),
            exact: false,
            english: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct PoetSearchParams {
    pub q: String,
    pub offset: u32,
    pub era_slugs: Vec<String>,
    pub page_size: u32,
    pub exact: bool,
    pub english: bool,
}

impl Default for PoetSearchParams {
    fn default() -> Self {
        Self {
            q: String::new(),
            offset: 0,
            era_slugs: Vec::new(),
            page_size: SEARCH_POETS_PER_PAGE,
            exact: false,
            english: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct PoetPosition {
    pub score: Option<f64>,
    pub poems_count: i64,
    pub name_sort: String,
    pub id: i32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct PoetListParams {
    pub q: String,
    pub era_slugs: Vec<String>,
    pub cursor: Option<Cursor<PoetPosition>>,
    pub page_size: u32,
    pub english: bool,
}

impl Default for PoetListParams {
    fn default() -> Self {
        Self {
            q: String::new(),
            era_slugs: Vec::new(),
            cursor: None,
            page_size: POETS_PER_PAGE,
            english: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum SearchTypeParam {
    Poems,
    Poets,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum ExactFlag {
    True,
    False,
}

impl<T> PageResponse<T> {
    pub fn at_offset(data: Vec<T>, total_count: u32, offset: u32, page_size: u32) -> Self {
        let following = offset.saturating_add(page_size);
        Self {
            data,
            total_count,
            next_cursor: (following < total_count
                && following.saturating_add(page_size) <= SEARCH_RESULT_WINDOW)
                .then(|| pagination::encode_offset_cursor(following)),
            previous_cursor: (offset > 0)
                .then(|| pagination::encode_offset_cursor(offset.saturating_sub(page_size))),
        }
    }
}

#[cfg(test)]
mod tests {

    use super::*;

    #[test]
    fn the_search_types_are_the_shared_search_type_values() {
        let names: Vec<String> = [SearchTypeParam::Poems, SearchTypeParam::Poets]
            .iter()
            .map(|kind| {
                serde_json::to_value(kind)
                    .unwrap()
                    .as_str()
                    .unwrap()
                    .to_string()
            })
            .collect();
        assert_eq!(names, SEARCH_TYPE_VALUES);
    }

    fn offsets(page: &PageResponse<u8>) -> (Option<u32>, Option<u32>) {
        let read = |raw: &Option<String>| raw.as_deref().and_then(pagination::decode_offset_cursor);
        (read(&page.next_cursor), read(&page.previous_cursor))
    }

    #[test]
    fn a_search_page_points_to_its_neighbours_inside_the_result_window() {
        assert_eq!(
            offsets(&PageResponse::at_offset(vec![], 45, 0, 20)),
            (Some(20), None)
        );
        assert_eq!(
            offsets(&PageResponse::at_offset(vec![], 45, 20, 20)),
            (Some(40), Some(0))
        );
        assert_eq!(
            offsets(&PageResponse::at_offset(vec![], 45, 40, 20)),
            (None, Some(20))
        );
        assert_eq!(
            offsets(&PageResponse::at_offset(vec![], 40, 20, 20)),
            (None, Some(0))
        );
        assert_eq!(
            offsets(&PageResponse::at_offset(vec![], 10_000, 9960, 20)),
            (Some(9980), Some(9940))
        );
        assert_eq!(
            offsets(&PageResponse::at_offset(vec![], 10_000, 9980, 20)),
            (None, Some(9960))
        );
        assert_eq!(
            offsets(&PageResponse::at_offset(vec![], 0, 0, 20)),
            (None, None)
        );
    }
}
