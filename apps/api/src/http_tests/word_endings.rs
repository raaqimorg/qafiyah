use std::sync::Arc;

use async_trait::async_trait;
use axum::http::StatusCode;

use crate::domain::StoreError;
use crate::domain::paging::{Cursor, Slice};
use crate::domain::word_endings::{WordEnding, WordEndingRepository, WordEndingWord};
use crate::http_tests::empty_hits;
use crate::state::AppState;
use crate::test_support::{FakeEs, request, send, state};

struct Endings {
    rows: Vec<(&'static str, &'static str, i32)>,
}

fn ending(row: &(&str, &str, i32)) -> WordEnding {
    WordEnding {
        ending: row.0.into(),
        slug: row.1.into(),
        words_count: row.2,
    }
}

fn parent(ending: &str) -> Option<String> {
    let mut letters = ending.chars();
    letters.next()?;
    let rest: String = letters.collect();
    (!rest.is_empty()).then_some(rest)
}

#[async_trait]
impl WordEndingRepository for Endings {
    async fn find_by_slug(&self, slug: &str) -> Result<Option<WordEnding>, StoreError> {
        Ok(self.rows.iter().find(|row| row.1 == slug).map(ending))
    }

    async fn among(&self, endings: &[String]) -> Result<Vec<WordEnding>, StoreError> {
        Ok(self
            .rows
            .iter()
            .filter(|row| endings.iter().any(|wanted| wanted == row.0))
            .map(ending)
            .collect())
    }

    async fn children(&self, of: Option<&str>) -> Result<Vec<WordEnding>, StoreError> {
        Ok(self
            .rows
            .iter()
            .filter(|row| parent(row.0).as_deref() == of)
            .map(ending)
            .collect())
    }

    async fn slugs(&self) -> Result<Vec<String>, StoreError> {
        Ok(self.rows.iter().map(|row| row.1.to_string()).collect())
    }

    async fn words(
        &self,
        ending: &str,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<Slice<WordEndingWord, i32>, StoreError> {
        let count = self
            .rows
            .iter()
            .find(|row| row.0 == ending)
            .map_or(0, |row| row.2);
        Ok(Slice {
            items: (1..=count)
                .map(|rank| WordEndingWord {
                    rank,
                    word: format!("كلمة{ending}"),
                    uses: 5,
                    final_uses: 2,
                })
                .collect(),
            next: None,
            prev: None,
        })
    }
}

async fn with_endings(full: bool) -> (FakeEs, AppState) {
    let es = FakeEs::serving(StatusCode::OK, empty_hits()).await;
    let mut state = state(&es);
    let rows = if full {
        vec![
            ("ة", "aaaa", 13),
            ("رة", "bbbb", 12),
            ("ارة", "cccc", 12),
            ("يارة", "AbCd", 12),
        ]
    } else {
        Vec::new()
    };
    state.word_endings = Arc::new(Endings { rows });
    (es, state)
}

#[tokio::test]
async fn the_list_holds_the_one_letter_endings() {
    let (_es, state) = with_endings(true).await;
    let body = send(crate::app(state), request("GET", "/v1/word-endings"))
        .await
        .json();
    assert_eq!(
        body["data"],
        serde_json::json!([{ "ending": "ة", "slug": "aaaa", "wordsCount": 13 }])
    );
}

#[tokio::test]
async fn an_empty_catalog_lists_nothing() {
    let (_es, state) = with_endings(false).await;
    let sent = send(crate::app(state), request("GET", "/v1/word-endings")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.json()["data"], serde_json::json!([]));
}

#[tokio::test]
async fn an_ending_names_its_shorter_and_longer_endings() {
    let (_es, state) = with_endings(true).await;
    let body = send(crate::app(state), request("GET", "/v1/word-endings/cccc"))
        .await
        .json();
    assert_eq!(body["data"]["ending"], "ارة");
    assert_eq!(body["data"]["wordsCount"], 12);
    let shorter: Vec<&str> = body["data"]["shorter"]
        .as_array()
        .expect("shorter")
        .iter()
        .filter_map(|item| item["ending"].as_str())
        .collect();
    assert_eq!(shorter, vec!["ة", "رة"]);
    assert_eq!(body["data"]["longer"][0]["slug"], "AbCd");
}

#[tokio::test]
async fn the_slugs_list_every_ending() {
    let (_es, state) = with_endings(true).await;
    let body = send(crate::app(state), request("GET", "/v1/word-endings/slugs"))
        .await
        .json();
    assert_eq!(
        body["data"],
        serde_json::json!([{ "slug": "aaaa" }, { "slug": "bbbb" }, { "slug": "cccc" }, { "slug": "AbCd" }])
    );
}

#[tokio::test]
async fn an_unknown_or_retired_slug_is_not_found() {
    let (_es, state) = with_endings(true).await;
    let one = send(
        crate::app(state.clone()),
        request("GET", "/v1/word-endings/ZzZz"),
    )
    .await;
    assert_eq!(one.status, StatusCode::NOT_FOUND);
    assert_eq!(one.json()["detail"], "Word ending not found");
    let words = send(
        crate::app(state),
        request("GET", "/v1/word-endings/ZzZz/words"),
    )
    .await;
    assert_eq!(words.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_malformed_slug_is_a_bad_request() {
    let (_es, state) = with_endings(true).await;
    for path in [
        "/v1/word-endings/abc",
        "/v1/word-endings/%D8%A7%D9%85",
        "/v1/word-endings/ab1d/words",
    ] {
        let sent = send(crate::app(state.clone()), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
    }
}

#[tokio::test]
async fn the_words_page_carries_the_total_and_cursors() {
    let (_es, state) = with_endings(true).await;
    let body = send(
        crate::app(state),
        request("GET", "/v1/word-endings/AbCd/words"),
    )
    .await
    .json();
    assert_eq!(body["total"], 12);
    assert_eq!(body["data"].as_array().expect("data").len(), 12);
    assert_eq!(
        body["data"][0],
        serde_json::json!({ "word": "كلمةيارة", "uses": 5, "finalUses": 2 })
    );
    assert!(body["next"].is_null() && body["prev"].is_null());
}

#[tokio::test]
async fn an_unknown_query_parameter_is_a_bad_request() {
    let (_es, state) = with_endings(true).await;
    let sent = send(crate::app(state), request("GET", "/v1/word-endings?page=2")).await;
    assert_eq!(sent.status, StatusCode::BAD_REQUEST);
}
