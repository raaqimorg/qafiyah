use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use hmac::{Hmac, KeyInit, Mac};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize, de};
use sha2::Sha256;
use std::convert::Infallible;
use std::sync::OnceLock;

use axum::extract::{FromRequestParts, OriginalUri};
use axum::http::request::Parts;
use utoipa::openapi::RefOr;
use utoipa::openapi::schema::{ObjectBuilder, Schema, Type};

use crate::features::search::types::MAX_SEARCH_RESULT_COUNT;

pub const MAX_CURSOR_LENGTH: usize = 512;
const SIGNATURE_LENGTH: usize = 16;

static CURSOR_SECRET: OnceLock<Vec<u8>> = OnceLock::new();

pub fn set_cursor_secret(secret: &[u8]) {
    CURSOR_SECRET.get_or_init(|| secret.to_vec());
}

fn cursor_secret() -> &'static [u8] {
    CURSOR_SECRET.get_or_init(|| rand::random::<[u8; 32]>().to_vec())
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ListScope(String);

impl ListScope {
    pub fn of(path: &str, query: Option<&str>) -> Self {
        let mut pairs: Vec<(String, String)> =
            form_urlencoded::parse(query.unwrap_or_default().as_bytes())
                .filter(|(name, _)| name != "cursor" && name != "locale")
                .map(|(name, value)| (name.into_owned(), value.into_owned()))
                .collect();
        pairs.sort();
        let query: String = form_urlencoded::Serializer::new(String::new())
            .extend_pairs(pairs)
            .finish();
        Self(format!("{path}?{query}"))
    }
}

impl<S: Send + Sync> FromRequestParts<S> for ListScope {
    type Rejection = Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let uri = parts
            .extensions
            .get::<OriginalUri>()
            .map_or(&parts.uri, |OriginalUri(uri)| uri);
        Ok(Self::of(uri.path(), uri.query()))
    }
}

fn signature(scope: &ListScope, payload: &[u8]) -> Option<Hmac<Sha256>> {
    let mut mac = Hmac::<Sha256>::new_from_slice(cursor_secret()).ok()?;
    mac.update(scope.0.as_bytes());
    mac.update(&[0]);
    mac.update(payload);
    Some(mac)
}

fn sign(scope: &ListScope, mut payload: Vec<u8>) -> Vec<u8> {
    if let Some(mac) = signature(scope, &payload) {
        let tag = mac.finalize().into_bytes();
        payload.extend_from_slice(tag.get(..SIGNATURE_LENGTH).unwrap_or_default());
    }
    payload
}

#[derive(Debug, Clone)]
struct Signed {
    payload: Vec<u8>,
    tag: Vec<u8>,
}

impl Signed {
    fn holds_for(&self, scope: &ListScope) -> bool {
        signature(scope, &self.payload)
            .is_some_and(|mac| mac.verify_truncated_left(&self.tag).is_ok())
    }
}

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
pub struct Page<T, K> {
    pub items: Vec<T>,
    pub cursor: Option<Cursor<K>>,
    pub next_cursor: Option<Cursor<K>>,
    pub previous_cursor: Option<Cursor<K>>,
}

impl<T, K> Page<T, K> {
    pub fn empty() -> Self {
        Self {
            items: Vec::new(),
            cursor: None,
            next_cursor: None,
            previous_cursor: None,
        }
    }

    pub fn map<U>(self, convert: impl FnMut(T) -> U) -> Page<U, K> {
        Page {
            items: self.items.into_iter().map(convert).collect(),
            cursor: self.cursor,
            next_cursor: self.next_cursor,
            previous_cursor: self.previous_cursor,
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

pub fn build_page<T, K: Clone>(
    mut rows: Vec<T>,
    cursor: Option<&Cursor<K>>,
    page_size: u32,
    key: impl Fn(&T) -> K,
) -> Page<T, K> {
    let page_size = usize::try_from(page_size).unwrap_or(usize::MAX);
    let more = rows.len() > page_size;
    let beyond = rows.get(page_size).map(&key);
    rows.truncate(page_size);
    let backward = cursor.is_some_and(Cursor::is_before);
    if backward {
        rows.reverse();
    }
    let first = rows.first().map(&key);
    let last = rows.last().map(&key);
    let (next_cursor, previous_cursor) = match cursor {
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
    let own_cursor = match cursor {
        None => None,
        Some(Cursor::After(start)) => Some(Cursor::After(start.clone())),
        Some(Cursor::Before(_)) => beyond.map(Cursor::After),
    };
    Page {
        items: rows,
        cursor: own_cursor,
        next_cursor,
        previous_cursor,
    }
}

pub trait CursorKey: Sized {
    type Wire: Serialize + DeserializeOwned;

    fn into_wire(self) -> Self::Wire;
    fn from_wire(wire: Self::Wire) -> Self;
}

impl CursorKey for i32 {
    type Wire = Self;

    fn into_wire(self) -> Self {
        self
    }

    fn from_wire(wire: Self) -> Self {
        wire
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Wire<W> {
    #[serde(skip_serializing_if = "Option::is_none")]
    after: Option<W>,
    #[serde(skip_serializing_if = "Option::is_none")]
    before: Option<W>,
    #[serde(skip_serializing_if = "Option::is_none")]
    page: Option<u32>,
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

pub fn encode_cursor<K: CursorKey>(cursor: Cursor<K>) -> String {
    encode_page_cursor(cursor, None, &ListScope::default())
}

pub fn encode_page_cursor<K: CursorKey>(
    cursor: Cursor<K>,
    page: Option<u32>,
    scope: &ListScope,
) -> String {
    let (after, before) = match cursor {
        Cursor::After(key) => (Some(key.into_wire()), None),
        Cursor::Before(key) => (None, Some(key.into_wire())),
    };
    let payload = serde_json::to_vec(&Wire {
        after,
        before,
        page,
    })
    .unwrap_or_default();
    URL_SAFE_NO_PAD.encode(sign(scope, payload))
}

fn signed_part<W: DeserializeOwned>(bytes: &[u8]) -> Option<(Wire<W>, Signed)> {
    let split = bytes.len().checked_sub(SIGNATURE_LENGTH)?;
    let (payload, tag) = bytes.split_at_checked(split)?;
    let wire = serde_json::from_slice::<Wire<W>>(payload).ok()?;
    Some((
        wire,
        Signed {
            payload: payload.to_vec(),
            tag: tag.to_vec(),
        },
    ))
}

fn decode_page_cursor<K: CursorKey>(raw: &str) -> Option<PageCursor<K>> {
    let bytes = URL_SAFE_NO_PAD.decode(raw).ok()?;
    let (wire, signed) = match signed_part::<K::Wire>(&bytes) {
        Some((wire, signed)) => (wire, Some(signed)),
        None => (serde_json::from_slice::<Wire<K::Wire>>(&bytes).ok()?, None),
    };
    if wire.page == Some(0) {
        return None;
    }
    let cursor = match (wire.after, wire.before) {
        (Some(key), None) => Cursor::After(K::from_wire(key)),
        (None, Some(key)) => Cursor::Before(K::from_wire(key)),
        _ => return None,
    };
    Some(PageCursor {
        cursor,
        page: wire.page.filter(|_| signed.is_some()),
        signed,
    })
}

pub fn decode_cursor<K: CursorKey>(raw: &str) -> Option<Cursor<K>> {
    decode_page_cursor(raw).map(|page_cursor| page_cursor.cursor)
}

pub fn encode_offset_cursor(offset: u32) -> String {
    to_text(&Offset { offset })
}

pub fn decode_offset_cursor(raw: &str) -> Option<u32> {
    from_text::<Offset>(raw).map(|wire| wire.offset)
}

pub const NOT_A_CURSOR: &str =
    "must be the `nextCursor` or `previousCursor` value of a page of this list";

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
pub struct PageCursor<K> {
    cursor: Cursor<K>,
    page: Option<u32>,
    signed: Option<Signed>,
}

impl<K: CursorKey> PageCursor<K> {
    pub fn parse(raw: &str) -> Result<Self, String> {
        decode_page_cursor(raw).ok_or_else(|| NOT_A_CURSOR.to_string())
    }

    pub fn into_inner(self) -> Cursor<K> {
        self.cursor
    }

    pub fn split(cursor: Option<Self>, scope: &ListScope) -> (Option<Cursor<K>>, Option<u32>) {
        match cursor {
            None => (None, Some(1)),
            Some(Self {
                cursor,
                page,
                signed,
            }) => {
                let trusted = signed.is_some_and(|signed| signed.holds_for(scope));
                (Some(cursor), page.filter(|_| trusted))
            }
        }
    }
}

impl<'de, K: CursorKey> Deserialize<'de> for PageCursor<K> {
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
pub struct OffsetCursor<const PAGE_SIZE: u32>(u32);

impl<const PAGE_SIZE: u32> OffsetCursor<PAGE_SIZE> {
    pub fn parse(raw: &str) -> Result<Self, String> {
        decode_offset_cursor(raw)
            .filter(|offset| offset.is_multiple_of(PAGE_SIZE))
            .filter(|offset| offset.saturating_add(PAGE_SIZE) <= MAX_SEARCH_RESULT_COUNT)
            .map(Self)
            .ok_or_else(|| NOT_A_CURSOR.to_string())
    }

    pub fn offset(self) -> u32 {
        self.0
    }
}

impl<'de, const PAGE_SIZE: u32> Deserialize<'de> for OffsetCursor<PAGE_SIZE> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&cursor_text(deserializer)?).map_err(de::Error::custom)
    }
}

impl<const PAGE_SIZE: u32> utoipa::PartialSchema for OffsetCursor<PAGE_SIZE> {
    fn schema() -> RefOr<Schema> {
        cursor_schema()
    }
}

#[derive(Debug, Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct SlugPageParams {
    /// The `nextCursor` or `previousCursor` value of a page of slugs. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    pub cursor: Option<IdCursor>,
}

#[cfg(test)]
mod tests {

    use super::*;
    use crate::features::poets::types::PoetCursorKey;

    fn page(rows: &[i32], cursor: Option<Cursor<i32>>) -> Page<i32, i32> {
        build_page(rows.to_vec(), cursor.as_ref(), 3, |row| *row)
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
            Page {
                items: vec![1, 2, 3],
                cursor: None,
                next_cursor: Some(Cursor::After(3)),
                previous_cursor: None
            }
        );
        assert_eq!(
            page(&[1, 2, 3], None),
            Page {
                items: vec![1, 2, 3],
                cursor: None,
                next_cursor: None,
                previous_cursor: None
            }
        );
    }

    #[test]
    fn a_page_after_a_cursor_points_back_to_its_first_row() {
        assert_eq!(
            page(&[4, 5, 6, 7], Some(Cursor::After(3))),
            Page {
                items: vec![4, 5, 6],
                cursor: Some(Cursor::After(3)),
                next_cursor: Some(Cursor::After(6)),
                previous_cursor: Some(Cursor::Before(4))
            }
        );
        assert_eq!(
            page(&[7], Some(Cursor::After(6))),
            Page {
                items: vec![7],
                cursor: Some(Cursor::After(6)),
                next_cursor: None,
                previous_cursor: Some(Cursor::Before(7))
            }
        );
    }

    #[test]
    fn a_page_before_a_cursor_arrives_nearest_first_and_reads_in_list_order() {
        assert_eq!(
            page(&[6, 5, 4, 3], Some(Cursor::Before(7))),
            Page {
                items: vec![4, 5, 6],
                cursor: Some(Cursor::After(3)),
                next_cursor: Some(Cursor::After(6)),
                previous_cursor: Some(Cursor::Before(4))
            }
        );
        assert_eq!(
            page(&[3, 2, 1], Some(Cursor::Before(4))),
            Page {
                items: vec![1, 2, 3],
                cursor: None,
                next_cursor: Some(Cursor::After(3)),
                previous_cursor: None
            }
        );
    }

    #[test]
    fn an_empty_page_points_nowhere() {
        for cursor in [None, Some(Cursor::Before(1))] {
            assert_eq!(
                page(&[], cursor),
                Page {
                    items: vec![],
                    cursor: None,
                    next_cursor: None,
                    previous_cursor: None
                }
            );
        }
        assert_eq!(page(&[], Some(Cursor::After(9))).next_cursor, None);
        assert_eq!(page(&[], Some(Cursor::After(9))).previous_cursor, None);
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
            build_page(rows, cursor, 3, |row| *row)
        };
        let mut forward = vec![fetch(None)];
        while let Some(next) = forward.last().and_then(|page| page.next_cursor.clone()) {
            forward.push(fetch(Some(&next)));
        }
        let pages: Vec<Vec<i32>> = forward.iter().map(|page| page.items.clone()).collect();
        assert_eq!(
            pages,
            [vec![1, 2, 3], vec![4, 5, 6], vec![7, 8, 9], vec![10]]
        );
        let mut back = vec![forward.last().expect("a last page").items.clone()];
        let mut cursor = forward.last().and_then(|page| page.previous_cursor.clone());
        while let Some(prev) = cursor {
            let page = fetch(Some(&prev));
            back.push(page.items.clone());
            cursor = page.previous_cursor;
        }
        back.reverse();
        assert_eq!(back, pages);
    }

    #[test]
    fn a_page_opened_backward_names_the_cursor_that_opens_it_forward() {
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
            build_page(rows, cursor, 3, |row| *row)
        };
        let mut forward = vec![(None, fetch(None))];
        while let Some(next) = forward
            .last()
            .and_then(|(_, page)| page.next_cursor.clone())
        {
            let page = fetch(Some(&next));
            forward.push((Some(next), page));
        }
        for (opened_by, page) in &forward {
            assert_eq!(&page.cursor, opened_by);
            if let Some(previous) = &page.previous_cursor {
                let before = fetch(Some(previous));
                let index = forward
                    .iter()
                    .position(|(_, other)| other.items == before.items)
                    .expect("the previous page is a forward page");
                assert_eq!(before.cursor, forward[index].0);
            }
        }
    }

    fn unsigned<T: Serialize>(wire: &T) -> String {
        to_text(wire)
    }

    #[test]
    fn a_cursor_is_url_safe_text_that_reads_back_as_itself() {
        assert_eq!(
            decode_cursor(&encode_cursor(Cursor::After(1264))),
            Some(Cursor::After(1264))
        );
        assert_eq!(
            decode_cursor(&encode_cursor(Cursor::Before(7))),
            Some(Cursor::Before(7))
        );
        assert_eq!(decode_offset_cursor(&encode_offset_cursor(40)), Some(40));
        let poet = PoetCursorKey {
            score: Some(2.5),
            poem_count: 12,
            name_sort: "احمد".into(),
            id: 7,
        };
        let raw = encode_cursor(Cursor::Before(poet.clone()));
        assert!(
            raw.bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"-_".contains(&byte))
        );
        assert_eq!(decode_cursor(&raw), Some(Cursor::Before(poet)));
    }

    #[test]
    fn a_poet_score_reads_back_exactly() {
        for score in [
            13.171_195_983_886_719,
            18.693_016_052_246_094,
            27.196_189_880_371_094,
        ] {
            let key = PoetCursorKey {
                score: Some(score),
                poem_count: 2,
                name_sort: "علي".into(),
                id: 15726,
            };
            let raw = encode_cursor(Cursor::After(key.clone()));
            assert_eq!(decode_cursor(&raw), Some(Cursor::After(key)), "{score}");
        }
    }

    fn scope(query: &str) -> ListScope {
        ListScope::of("/v1/poems", Some(query))
    }

    #[test]
    fn a_cursor_carries_the_number_of_the_page_it_opens() {
        let list = scope("era=jahili");
        let raw = encode_page_cursor(Cursor::After(1264), Some(3), &list);
        let (cursor, page) =
            PageCursor::split(Some(PageCursor::<i32>::parse(&raw).unwrap()), &list);
        assert_eq!((cursor, page), (Some(Cursor::After(1264)), Some(3)));
        assert_eq!(PageCursor::<i32>::split(None, &list), (None, Some(1)));
    }

    #[test]
    fn a_list_is_the_same_whatever_the_order_of_its_filters_its_cursor_and_its_locale() {
        assert_eq!(
            scope("meter=b&era=jahili&meter=a&cursor=x&locale=en"),
            scope("era=jahili&meter=a&meter=b")
        );
        assert_ne!(scope("era=jahili"), scope("era=abbasi"));
        assert_ne!(
            ListScope::of("/v1/poems", None),
            ListScope::of("/v1/poets", None)
        );
    }

    #[test]
    fn a_cursor_opens_another_list_with_no_number() {
        let raw = encode_page_cursor(Cursor::After(1264), Some(5), &scope("era=jahili"));
        for other in [
            scope("era=abbasi"),
            scope("era=jahili&meter=altawil"),
            ListScope::of("/v1/feelings/alhuzn/verses", None),
        ] {
            let cursor = PageCursor::<i32>::parse(&raw).unwrap();
            assert_eq!(
                PageCursor::split(Some(cursor), &other),
                (Some(Cursor::After(1264)), None),
                "{other:?}"
            );
        }
    }

    #[test]
    fn a_cursor_without_a_valid_signature_opens_its_page_with_no_number() {
        let list = scope("");
        let signed = encode_page_cursor(Cursor::After(1264), Some(3), &list);
        let mut bytes = URL_SAFE_NO_PAD.decode(&signed).unwrap();
        let page = bytes
            .windows(8)
            .position(|window| window == b"\"page\":3")
            .unwrap();
        if let Some(byte) = bytes.get_mut(page.saturating_add(7)) {
            *byte = b'9';
        }
        let tampered = URL_SAFE_NO_PAD.encode(bytes);
        for raw in [
            "eyJhZnRlciI6MTI2NH0".to_string(),
            unsigned(&serde_json::json!({ "after": 1264, "page": 999 })),
            tampered,
        ] {
            let cursor = PageCursor::<i32>::parse(&raw).unwrap();
            assert_eq!(
                PageCursor::split(Some(cursor), &list),
                (Some(Cursor::After(1264)), None),
                "{raw}"
            );
        }
    }

    #[test]
    fn anything_but_a_cursor_of_the_right_kind_is_refused() {
        for raw in ["", "1264", "eyJhZnRlciI6MTI2NH0=", "not base64!", "e30"] {
            assert_eq!(decode_cursor::<i32>(raw), None, "{raw}");
        }
        assert_eq!(
            decode_cursor::<i32>(&unsigned(&serde_json::json!({ "after": "x" }))),
            None
        );
        assert_eq!(
            decode_cursor::<i32>(&unsigned(&serde_json::json!({ "after": 1, "x": 2 }))),
            None
        );
        assert_eq!(
            decode_cursor::<PoetCursorKey>(&encode_cursor(Cursor::After(5))),
            None
        );
        assert_eq!(decode_offset_cursor(&encode_cursor(Cursor::After(5))), None);
        assert_eq!(decode_cursor::<i32>(&encode_offset_cursor(5)), None);
        for wire in [
            serde_json::json!({ "page": 2 }),
            serde_json::json!({ "after": 1, "before": 2 }),
        ] {
            assert_eq!(decode_cursor::<i32>(&unsigned(&wire)), None, "{wire}");
        }
        assert_eq!(
            decode_cursor::<i32>(&encode_page_cursor(
                Cursor::After(1),
                Some(0),
                &ListScope::default()
            )),
            None
        );
        assert_eq!(
            decode_cursor::<i32>(&unsigned(&serde_json::json!({ "after": 1, "page": 0 }))),
            None
        );
    }

    #[test]
    fn a_cursor_parameter_reads_only_a_cursor_that_a_page_gave_out() {
        let next = encode_cursor(Cursor::After(1264));
        assert!(matches!(
            PageCursor::<i32>::parse(&next).unwrap().into_inner(),
            Cursor::After(1264)
        ));
        assert_eq!(PageCursor::<i32>::parse("2").unwrap_err(), NOT_A_CURSOR);
        let long = "A".repeat(MAX_CURSOR_LENGTH + 1);
        assert!(serde_html_form::from_str::<SlugPageParams>(&format!("cursor={long}")).is_err());
    }

    #[test]
    fn a_search_cursor_stays_inside_the_result_window() {
        let last = encode_offset_cursor(MAX_SEARCH_RESULT_COUNT - 20);
        assert_eq!(OffsetCursor::<20>::parse(&last).unwrap().offset(), 9980);
        let past = encode_offset_cursor(MAX_SEARCH_RESULT_COUNT - 19);
        assert_eq!(OffsetCursor::<20>::parse(&past).unwrap_err(), NOT_A_CURSOR);
        let poems = encode_cursor(Cursor::After(1));
        assert!(OffsetCursor::<20>::parse(&poems).is_err());
    }

    #[test]
    fn a_search_cursor_lands_on_the_start_of_a_page() {
        assert_eq!(
            OffsetCursor::<20>::parse(&encode_offset_cursor(40))
                .unwrap()
                .offset(),
            40
        );
        let between = encode_offset_cursor(7);
        assert_eq!(
            OffsetCursor::<20>::parse(&between).unwrap_err(),
            NOT_A_CURSOR
        );
    }
}
