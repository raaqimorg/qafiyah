use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize, de};
use utoipa::openapi::RefOr;
use utoipa::openapi::schema::{ObjectBuilder, Schema, Type};

use crate::search::types::{PoetPosition, SEARCH_RESULT_WINDOW};

pub const MAX_CURSOR_LENGTH: usize = 512;

#[derive(Debug, Clone, PartialEq)]
pub enum Cursor<K> {
    After(K),
    Before(K),
}

impl<K> Cursor<K> {
    pub fn key(&self) -> &K {
        match self {
            Self::After(key) | Self::Before(key) => key,
        }
    }

    pub fn is_before(&self) -> bool {
        matches!(self, Self::Before(_))
    }
}

#[derive(Debug, PartialEq)]
pub struct Slice<T, K> {
    pub items: Vec<T>,
    pub next: Option<Cursor<K>>,
    pub prev: Option<Cursor<K>>,
}

impl<T, K> Slice<T, K> {
    pub fn empty() -> Self {
        Self {
            items: Vec::new(),
            next: None,
            prev: None,
        }
    }

    pub fn map<U>(self, convert: impl FnMut(T) -> U) -> Slice<U, K> {
        Slice {
            items: self.items.into_iter().map(convert).collect(),
            next: self.next,
            prev: self.prev,
        }
    }
}

pub fn fetch_limit(page_size: u32) -> i64 {
    i64::from(page_size).saturating_add(1)
}

pub fn rank_window(cursor: Option<&Cursor<i32>>, page_size: u32) -> (i32, i32) {
    let span = i32::try_from(fetch_limit(page_size)).unwrap_or(i32::MAX);
    match cursor {
        Some(Cursor::Before(rank)) => (rank.saturating_sub(span).max(1), rank.saturating_sub(1)),
        Some(Cursor::After(rank)) => (rank.saturating_add(1), rank.saturating_add(span)),
        None => (1, span),
    }
}

pub fn slice<T, K>(
    mut rows: Vec<T>,
    cursor: Option<&Cursor<K>>,
    page_size: u32,
    key: impl Fn(&T) -> K,
) -> Slice<T, K> {
    let page_size = usize::try_from(page_size).unwrap_or(usize::MAX);
    let more = rows.len() > page_size;
    rows.truncate(page_size);
    let backward = cursor.is_some_and(Cursor::is_before);
    if backward {
        rows.reverse();
    }
    let first = rows.first().map(&key);
    let last = rows.last().map(&key);
    let (next, prev) = match cursor {
        None => (last.filter(|_| more).map(Cursor::After), None),
        Some(Cursor::After(_)) => (
            last.filter(|_| more).map(Cursor::After),
            first.map(Cursor::Before),
        ),
        Some(Cursor::Before(_)) => (
            last.map(Cursor::After),
            first.filter(|_| more).map(Cursor::Before),
        ),
    };
    Slice {
        items: rows,
        next,
        prev,
    }
}

pub trait Key: Sized {
    type Wire: Serialize + DeserializeOwned;

    fn into_wire(self) -> Self::Wire;
    fn from_wire(wire: Self::Wire) -> Self;
}

impl Key for i32 {
    type Wire = Self;

    fn into_wire(self) -> Self {
        self
    }

    fn from_wire(wire: Self) -> Self {
        wire
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PoetKey {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    score: Option<f64>,
    poems_count: i64,
    name_sort: String,
    id: i32,
}

impl Key for PoetPosition {
    type Wire = PoetKey;

    fn into_wire(self) -> PoetKey {
        PoetKey {
            score: self.score,
            poems_count: self.poems_count,
            name_sort: self.name_sort,
            id: self.id,
        }
    }

    fn from_wire(wire: PoetKey) -> Self {
        Self {
            score: wire.score,
            poems_count: wire.poems_count,
            name_sort: wire.name_sort,
            id: wire.id,
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
enum Wire<W> {
    After(W),
    Before(W),
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Offset {
    offset: u32,
}

fn to_text<T: Serialize>(value: &T) -> String {
    URL_SAFE_NO_PAD.encode(serde_json::to_vec(value).unwrap_or_default())
}

fn from_text<T: DeserializeOwned>(raw: &str) -> Option<T> {
    let bytes = URL_SAFE_NO_PAD.decode(raw).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub fn encode<K: Key>(cursor: Cursor<K>) -> String {
    to_text(&match cursor {
        Cursor::After(key) => Wire::After(key.into_wire()),
        Cursor::Before(key) => Wire::Before(key.into_wire()),
    })
}

pub fn decode<K: Key>(raw: &str) -> Option<Cursor<K>> {
    Some(match from_text::<Wire<K::Wire>>(raw)? {
        Wire::After(wire) => Cursor::After(K::from_wire(wire)),
        Wire::Before(wire) => Cursor::Before(K::from_wire(wire)),
    })
}

pub fn encode_offset(offset: u32) -> String {
    to_text(&Offset { offset })
}

pub fn decode_offset(raw: &str) -> Option<u32> {
    from_text::<Offset>(raw).map(|wire| wire.offset)
}

pub const NOT_A_CURSOR: &str = "must be the `next` or `prev` value of a page of this list";

fn cursor_schema() -> RefOr<Schema> {
    ObjectBuilder::new()
        .schema_type(Type::String)
        .max_length(Some(MAX_CURSOR_LENGTH))
        .pattern(Some("^[A-Za-z0-9_-]+$"))
        .into()
}

fn cursor_text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let raw = String::deserialize(deserializer)?;
    if raw.len() > MAX_CURSOR_LENGTH {
        return Err(de::Error::custom(NOT_A_CURSOR));
    }
    Ok(raw)
}

#[derive(Debug)]
pub struct PageCursor<K>(Cursor<K>);

impl<K: Key> PageCursor<K> {
    pub fn parse(raw: &str) -> Result<Self, String> {
        decode(raw)
            .map(Self)
            .ok_or_else(|| NOT_A_CURSOR.to_string())
    }

    pub fn into_inner(self) -> Cursor<K> {
        self.0
    }
}

impl<'de, K: Key> Deserialize<'de> for PageCursor<K> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&cursor_text(deserializer)?).map_err(de::Error::custom)
    }
}

impl<K> utoipa::PartialSchema for PageCursor<K> {
    fn schema() -> RefOr<Schema> {
        cursor_schema()
    }
}

pub type IdCursor = PageCursor<i32>;

#[derive(Debug, Clone, Copy)]
pub struct SearchCursor<const PAGE_SIZE: u32>(u32);

impl<const PAGE_SIZE: u32> SearchCursor<PAGE_SIZE> {
    pub fn parse(raw: &str) -> Result<Self, String> {
        decode_offset(raw)
            .filter(|offset| offset.saturating_add(PAGE_SIZE) <= SEARCH_RESULT_WINDOW)
            .map(Self)
            .ok_or_else(|| NOT_A_CURSOR.to_string())
    }

    pub fn offset(self) -> u32 {
        self.0
    }
}

impl<'de, const PAGE_SIZE: u32> Deserialize<'de> for SearchCursor<PAGE_SIZE> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&cursor_text(deserializer)?).map_err(de::Error::custom)
    }
}

impl<const PAGE_SIZE: u32> utoipa::PartialSchema for SearchCursor<PAGE_SIZE> {
    fn schema() -> RefOr<Schema> {
        cursor_schema()
    }
}

#[derive(Debug, Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct SlugsParams {
    /// The `next` or `prev` value of a page of slugs. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    pub cursor: Option<IdCursor>,
}

#[cfg(test)]
mod tests {

    use super::*;

    fn page(rows: &[i32], cursor: Option<Cursor<i32>>) -> Slice<i32, i32> {
        slice(rows.to_vec(), cursor.as_ref(), 3, |row| *row)
    }

    #[test]
    fn a_rank_window_starts_at_rank_one_and_fetches_one_extra_row() {
        assert_eq!(rank_window(None, 3), (1, 4));
    }

    #[test]
    fn a_rank_window_after_a_rank_starts_on_the_next_rank() {
        assert_eq!(rank_window(Some(&Cursor::After(4)), 3), (5, 8));
    }

    #[test]
    fn a_rank_window_before_a_rank_never_goes_below_rank_one() {
        assert_eq!(rank_window(Some(&Cursor::Before(3)), 3), (1, 2));
    }

    #[test]
    fn the_first_page_points_forward_only_when_a_row_is_left_over() {
        assert_eq!(
            page(&[1, 2, 3, 4], None),
            Slice {
                items: vec![1, 2, 3],
                next: Some(Cursor::After(3)),
                prev: None
            }
        );
        assert_eq!(
            page(&[1, 2, 3], None),
            Slice {
                items: vec![1, 2, 3],
                next: None,
                prev: None
            }
        );
    }

    #[test]
    fn a_page_after_a_cursor_points_back_to_its_first_row() {
        assert_eq!(
            page(&[4, 5, 6, 7], Some(Cursor::After(3))),
            Slice {
                items: vec![4, 5, 6],
                next: Some(Cursor::After(6)),
                prev: Some(Cursor::Before(4))
            }
        );
        assert_eq!(
            page(&[7], Some(Cursor::After(6))),
            Slice {
                items: vec![7],
                next: None,
                prev: Some(Cursor::Before(7))
            }
        );
    }

    #[test]
    fn a_page_before_a_cursor_arrives_nearest_first_and_reads_in_list_order() {
        assert_eq!(
            page(&[6, 5, 4, 3], Some(Cursor::Before(7))),
            Slice {
                items: vec![4, 5, 6],
                next: Some(Cursor::After(6)),
                prev: Some(Cursor::Before(4))
            }
        );
        assert_eq!(
            page(&[3, 2, 1], Some(Cursor::Before(4))),
            Slice {
                items: vec![1, 2, 3],
                next: Some(Cursor::After(3)),
                prev: None
            }
        );
    }

    #[test]
    fn an_empty_page_points_nowhere() {
        for cursor in [None, Some(Cursor::After(9)), Some(Cursor::Before(1))] {
            assert_eq!(
                page(&[], cursor),
                Slice {
                    items: vec![],
                    next: None,
                    prev: None
                }
            );
        }
    }

    #[test]
    fn walking_forward_then_back_visits_the_same_pages() {
        let all: Vec<i32> = (1..=10).collect();
        let fetch = |cursor: Option<&Cursor<i32>>| {
            let rows: Vec<i32> = match cursor {
                None => all.iter().copied().take(4).collect(),
                Some(Cursor::After(k)) => all.iter().copied().filter(|r| r > k).take(4).collect(),
                Some(Cursor::Before(k)) => all
                    .iter()
                    .rev()
                    .copied()
                    .filter(|r| r < k)
                    .take(4)
                    .collect(),
            };
            slice(rows, cursor, 3, |row| *row)
        };
        let mut forward = vec![fetch(None)];
        while let Some(next) = forward.last().and_then(|page| page.next.clone()) {
            forward.push(fetch(Some(&next)));
        }
        let pages: Vec<Vec<i32>> = forward.iter().map(|page| page.items.clone()).collect();
        assert_eq!(
            pages,
            [vec![1, 2, 3], vec![4, 5, 6], vec![7, 8, 9], vec![10]]
        );
        let mut back = vec![forward.last().expect("a last page").items.clone()];
        let mut cursor = forward.last().and_then(|page| page.prev.clone());
        while let Some(prev) = cursor {
            let page = fetch(Some(&prev));
            back.push(page.items.clone());
            cursor = page.prev;
        }
        back.reverse();
        assert_eq!(back, pages);
    }

    #[test]
    fn a_cursor_is_url_safe_json_that_reads_back_as_itself() {
        assert_eq!(encode(Cursor::After(1264)), "eyJhZnRlciI6MTI2NH0");
        assert_eq!(
            decode::<i32>("eyJhZnRlciI6MTI2NH0"),
            Some(Cursor::After(1264))
        );
        assert_eq!(decode(&encode(Cursor::Before(7))), Some(Cursor::Before(7)));
        assert_eq!(decode_offset(&encode_offset(40)), Some(40));
        let poet = PoetPosition {
            score: Some(2.5),
            poems_count: 12,
            name_sort: "احمد".into(),
            id: 7,
        };
        let raw = encode(Cursor::Before(poet.clone()));
        assert!(
            raw.bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"-_".contains(&byte))
        );
        assert_eq!(decode(&raw), Some(Cursor::Before(poet)));
    }

    #[test]
    fn anything_but_a_cursor_of_the_right_kind_is_refused() {
        for raw in ["", "1264", "eyJhZnRlciI6MTI2NH0=", "not base64!", "e30"] {
            assert_eq!(decode::<i32>(raw), None, "{raw}");
        }
        assert_eq!(
            decode::<i32>(&to_text(&serde_json::json!({ "after": "x" }))),
            None
        );
        assert_eq!(
            decode::<i32>(&to_text(&serde_json::json!({ "after": 1, "x": 2 }))),
            None
        );
        assert_eq!(decode::<PoetPosition>(&encode(Cursor::After(5))), None);
        assert_eq!(decode_offset(&encode(Cursor::After(5))), None);
        assert_eq!(decode::<i32>(&encode_offset(5)), None);
    }

    #[test]
    fn a_cursor_parameter_reads_only_a_cursor_that_a_page_gave_out() {
        let next = encode(Cursor::After(1264));
        assert!(matches!(
            PageCursor::<i32>::parse(&next).unwrap().into_inner(),
            Cursor::After(1264)
        ));
        assert_eq!(PageCursor::<i32>::parse("2").unwrap_err(), NOT_A_CURSOR);
        let long = "A".repeat(MAX_CURSOR_LENGTH + 1);
        assert!(serde_html_form::from_str::<SlugsParams>(&format!("cursor={long}")).is_err());
    }

    #[test]
    fn a_search_cursor_stays_inside_the_result_window() {
        let last = encode_offset(SEARCH_RESULT_WINDOW - 20);
        assert_eq!(SearchCursor::<20>::parse(&last).unwrap().offset(), 9980);
        let past = encode_offset(SEARCH_RESULT_WINDOW - 19);
        assert_eq!(SearchCursor::<20>::parse(&past).unwrap_err(), NOT_A_CURSOR);
        let poems = encode(Cursor::After(1));
        assert!(SearchCursor::<20>::parse(&poems).is_err());
    }
}
