use std::sync::Arc;

use async_trait::async_trait;
use axum::http::StatusCode;

use crate::database::StoreError;
use crate::features::feelings::repository::FeelingRepository;
use crate::features::feelings::types::{FeelingRef, FeelingRow, FeelingVerse};
use crate::features::poems::types::PoemRef;
use crate::features::poets::types::PoetRef;
use crate::features::taxonomies::types::Term;
use crate::http::pagination::{Cursor, Page};
use crate::state::AppState;
use crate::test_support::{FakeSearchIndex, request, send_request, state};

struct FakeFeelingRepository {
    with_verses: bool,
}

fn row(id: i32, parent_id: Option<i32>, slug: &str) -> FeelingRow {
    FeelingRow {
        id,
        parent_id,
        slug: slug.into(),
        name: format!("ال{slug}"),
        wheel_name: Some(slug.to_uppercase()),
        sort_order: id,
        verse_count: 0,
    }
}

fn verse(feeling: &str) -> FeelingVerse {
    FeelingVerse {
        parts: vec!["a".into(), "b".into()],
        position: 1,
        feeling: FeelingRef {
            name: feeling.into(),
            slug: feeling.into(),
        },
        poem: PoemRef {
            title: "Title".into(),
            slug: "TnKK".into(),
        },
        poet: PoetRef {
            name: "Poet".into(),
            slug: "PAKT".into(),
            has_avatar: false,
            is_anonymous: false,
        },
        era: Term {
            name: "Era".into(),
            slug: "jahili".into(),
        },
    }
}

#[async_trait]
impl FeelingRepository for FakeFeelingRepository {
    async fn list(&self) -> Result<Vec<FeelingRow>, StoreError> {
        let counts = if self.with_verses {
            [3, 2, 1, 0]
        } else {
            [0; 4]
        };
        Ok([
            row(1, None, "sad"),
            row(2, Some(1), "lonely"),
            row(3, None, "happy"),
            row(4, Some(3), "free"),
        ]
        .into_iter()
        .zip(counts)
        .map(|(row, verse_count)| FeelingRow { verse_count, ..row })
        .collect())
    }

    async fn list_verses(
        &self,
        feeling_id: i32,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<Page<FeelingVerse, i32>, StoreError> {
        let items = match (self.with_verses, feeling_id) {
            (true, 1) => vec![verse("sad"), verse("lonely"), verse("lonely")],
            (true, 2) => vec![verse("lonely"), verse("lonely")],
            _ => Vec::new(),
        };
        Ok(Page {
            items,
            cursor: None,
            next_cursor: None,
            previous_cursor: None,
        })
    }
}

async fn with_feelings(with_verses: bool) -> (Arc<FakeSearchIndex>, AppState) {
    let search_index = FakeSearchIndex::empty();
    let mut state = state(&search_index);
    state.feelings = Arc::new(FakeFeelingRepository { with_verses });
    (search_index, state)
}

#[tokio::test]
async fn the_list_is_in_tree_order_with_branch_counts() {
    let (_es, state) = with_feelings(true).await;
    let body = send_request(crate::app(state), request("GET", "/v1/feelings"))
        .await
        .json();
    let rows = body["data"].as_array().expect("data");
    let slugs: Vec<&str> = rows.iter().filter_map(|r| r["slug"].as_str()).collect();
    assert_eq!(slugs, vec!["sad", "lonely", "happy"]);
    assert_eq!(rows[0]["verseCount"], 3);
    assert_eq!(rows[1]["parentSlug"], "sad");
    assert_eq!(rows[1]["wheelName"], "LONELY");
    assert!(rows[0].get("parentSlug").is_none());
}

#[tokio::test]
async fn a_core_lists_the_verses_of_its_whole_branch() {
    let (_es, state) = with_feelings(true).await;
    let body = send_request(crate::app(state), request("GET", "/v1/feelings/sad/verses"))
        .await
        .json();
    assert_eq!(body["totalCount"], 3);
    assert!(body["nextCursor"].is_null() && body["previousCursor"].is_null());
    assert_eq!(body["data"][1]["feeling"]["slug"], "lonely");
    assert_eq!(body["data"][0]["parts"], serde_json::json!(["a", "b"]));
    assert_eq!(body["data"][0]["poem"]["slug"], "TnKK");
}

#[tokio::test]
async fn a_feeling_without_verses_is_left_out_and_not_found() {
    let (_es, state) = with_feelings(true).await;
    let one = send_request(
        crate::app(state.clone()),
        request("GET", "/v1/feelings/free"),
    )
    .await;
    assert_eq!(one.status, StatusCode::NOT_FOUND);
    let page = send_request(
        crate::app(state),
        request("GET", "/v1/feelings/free/verses"),
    )
    .await;
    assert_eq!(page.status, StatusCode::NOT_FOUND);
    let (_es, empty) = with_feelings(false).await;
    let list = send_request(crate::app(empty), request("GET", "/v1/feelings")).await;
    assert_eq!(list.status, StatusCode::OK);
    assert_eq!(list.json()["data"], serde_json::json!([]));
}

#[tokio::test]
async fn an_unknown_feeling_is_a_404_and_a_malformed_slug_is_a_400() {
    let (_es, state) = with_feelings(true).await;
    let unknown = send_request(
        crate::app(state.clone()),
        request("GET", "/v1/feelings/nothing"),
    )
    .await;
    assert_eq!(unknown.status, StatusCode::NOT_FOUND);
    assert_eq!(unknown.json()["detail"], "Feeling not found");
    let verses = send_request(
        crate::app(state.clone()),
        request("GET", "/v1/feelings/nothing/verses"),
    )
    .await;
    assert_eq!(verses.status, StatusCode::NOT_FOUND);
    let malformed = send_request(crate::app(state), request("GET", "/v1/feelings/ZZ")).await;
    assert_eq!(malformed.status, StatusCode::BAD_REQUEST);
}
