use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::features::poems::types::PoemFilters;
use crate::features::poets::types::PoetRef;
use crate::features::search::service::{SEARCH_POEMS_PER_PAGE, SEARCH_POETS_PER_PAGE};
use crate::features::taxonomies::types::Term;
use crate::http::pagination;
use crate::http::response::PageResponse;

pub const SEARCH_SECTIONS: [&str; 2] = ["poems", "poets"];
pub const MAX_SEARCH_RESULT_COUNT: u32 = 10000;

#[derive(Debug, Clone, PartialEq)]
pub struct SearchResults<T> {
    pub results: T,
    pub total_count: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum PoemResultType {
    Poem,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum PoetResultType {
    Poet,
}

#[derive(Serialize, ToSchema)]
pub struct PoemSearchResult {
    /// Always `poem`.
    #[serde(rename = "type")]
    pub result_type: PoemResultType,
    /// The poem's title, without diacritics. Most poems are titled by their opening part.
    #[schema(example = "أمن أم أوفى دمنة لم تكلم")]
    pub title: String,
    /// The poem's four-letter, case-sensitive slug, for `GET /poems/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "gnNg")]
    pub slug: String,
    /// The best-matching verse, its two parts joined by `*`, with matched words wrapped in `<mark>`. The opening verse when no verse text matched, as on a title match or when browsing.
    #[schema(example = "<mark>أَََمِنْ أُمِّ أَوْفَى</mark> دِمْنَةٌ لمَ ْتَكَلَّمِ*بحُِوْمَانَةِ الدَّرَّاجِ فَالْمُتَثَلَّمِ")]
    pub snippet: String,
    /// The poet.
    pub poet: PoetRef,
    /// The poem's meter.
    pub meter: Term,
    /// The poem's era, which is its poet's.
    pub era: Term,
    /// The raw search score, higher first, comparable only within the poems section of one response. When browsing (no `query`) it only puts the classical eras first: 1.1 for a poem of the jahili through mamluki eras and 1 for any other, or 0 under an era filter.
    #[schema(example = 119903610)]
    pub relevance: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct PoemSearchParams {
    pub query: String,
    pub offset: u32,
    pub page_size: u32,
    pub filters: PoemFilters,
    pub is_exact: bool,
    pub locale: Option<String>,
}

impl Default for PoemSearchParams {
    fn default() -> Self {
        Self {
            query: String::new(),
            offset: 0,
            page_size: SEARCH_POEMS_PER_PAGE,
            filters: PoemFilters::default(),
            is_exact: false,
            locale: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct PoetSearchParams {
    pub query: String,
    pub offset: u32,
    pub eras: Vec<String>,
    pub page_size: u32,
    pub is_exact: bool,
    pub locale: Option<String>,
}

impl Default for PoetSearchParams {
    fn default() -> Self {
        Self {
            query: String::new(),
            offset: 0,
            eras: Vec::new(),
            page_size: SEARCH_POETS_PER_PAGE,
            is_exact: false,
            locale: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub enum SearchSection {
    Poems,
    Poets,
}

impl<T> PageResponse<T> {
    pub fn at_offset(data: Vec<T>, total_count: u32, offset: u32, page_size: u32) -> Self {
        let following = offset.saturating_add(page_size);
        Self {
            data,
            total_count,
            page_number: offset
                .checked_div(page_size)
                .map(|pages| pages.saturating_add(1)),
            cursor: (offset > 0).then(|| pagination::encode_offset_cursor(offset)),
            next_cursor: (following < total_count
                && following.saturating_add(page_size) <= MAX_SEARCH_RESULT_COUNT)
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
    fn the_search_sections_are_the_shared_search_section_values() {
        let names: Vec<String> = [SearchSection::Poems, SearchSection::Poets]
            .iter()
            .map(|section| {
                serde_json::to_value(section)
                    .unwrap()
                    .as_str()
                    .unwrap()
                    .to_string()
            })
            .collect();
        assert_eq!(names, SEARCH_SECTIONS);
    }

    fn offsets(page: &PageResponse<u8>) -> (Option<u32>, Option<u32>) {
        let read = |raw: &Option<String>| raw.as_deref().and_then(pagination::decode_offset_cursor);
        (read(&page.next_cursor), read(&page.previous_cursor))
    }

    #[test]
    fn a_search_page_points_to_its_neighbours_inside_the_result_limit() {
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
