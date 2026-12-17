use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use axum::http::StatusCode;

use crate::database::StoreError;
use crate::features::poems::repository::PoemRepository;
use crate::features::poems::service::MAX_RANDOM_POEM_ATTEMPT_COUNT;
use crate::features::poems::types::{Facets, PoemFilters, PoemRow, PoemSummary, RandomPoemRow};
use crate::features::poets::repository::PoetRepository;
use crate::features::poets::types::{Poet, PoetRef, PoetSitemapEntry};
use crate::features::taxonomies::types::Term;
use crate::http::pagination::{Cursor, Page};
use crate::state::AppState;
use crate::test_support::{FakeSearchIndex, request, send_request, state};

#[derive(Default)]
struct FakePoemRepository {
    stalled: bool,
    kept: Option<&'static str>,
    verses: Option<Vec<String>>,
    random_poems: Mutex<VecDeque<(&'static str, &'static str)>>,
}

fn with_random_poems(random_poems: &[(&'static str, &'static str)]) -> FakePoemRepository {
    FakePoemRepository {
        random_poems: Mutex::new(random_poems.iter().copied().collect()),
        ..FakePoemRepository::default()
    }
}

fn poem_row(verses: Vec<String>) -> PoemRow {
    let (name, slug) = (String::from("Name"), String::from("name"));
    PoemRow {
        title: "Title".into(),
        verse_count: 1,
        variant_source: None,
        variant_of_id: None,
        poet: PoetRef {
            name: name.clone(),
            slug: slug.clone(),
            has_avatar: false,
            is_anonymous: false,
        },
        era: Term {
            name: name.clone(),
            slug: slug.clone(),
        },
        meter: Term {
            name: name.clone(),
            slug: slug.clone(),
        },
        theme: Term {
            name: name.clone(),
            slug: slug.clone(),
        },
        rhyme: Term {
            name: name.clone(),
            slug: slug.clone(),
        },
        poem_type: Term { name, slug },
        verses,
        previous_poem: None,
        next_poem: None,
        variants: Vec::new(),
        related_poems: Vec::new(),
    }
}

#[async_trait]
impl PoemRepository for FakePoemRepository {
    async fn count(&self) -> Result<i32, StoreError> {
        if self.stalled {
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
        }
        Ok(0)
    }
    async fn list_slugs(
        &self,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<Page<String, i32>, StoreError> {
        Ok(Page::empty())
    }
    async fn list(
        &self,
        _: &PoemFilters,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<(Page<PoemSummary, i32>, i32), StoreError> {
        Ok((Page::empty(), 0))
    }
    async fn list_facets(&self, _: &PoemFilters) -> Result<Option<Facets>, StoreError> {
        Ok(None)
    }
    async fn find_by_slug(&self, _: &str) -> Result<Option<PoemRow>, StoreError> {
        Ok(self.verses.clone().map(poem_row))
    }
    async fn find_by_former_slug(&self, _: &str) -> Result<Option<String>, StoreError> {
        Ok(self.kept.map(String::from))
    }
    async fn find_random(&self) -> Result<Option<RandomPoemRow>, StoreError> {
        Ok(self
            .random_poems
            .lock()
            .expect("the random poem queue")
            .pop_front()
            .map(|(slug, verse)| RandomPoemRow {
                poet_name: "Poet".into(),
                verses: vec![verse.into()],
                slug: slug.into(),
            }))
    }
}

struct FakePoetRepository {
    kept: Option<&'static str>,
}

#[async_trait]
impl PoetRepository for FakePoetRepository {
    async fn find_by_slug(&self, _: &str) -> Result<Option<Poet>, StoreError> {
        Ok(None)
    }
    async fn find_by_former_slug(&self, _: &str) -> Result<Option<String>, StoreError> {
        Ok(self.kept.map(String::from))
    }
    async fn count(&self) -> Result<i32, StoreError> {
        Ok(0)
    }
    async fn list_slugs(
        &self,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<Page<PoetSitemapEntry, i32>, StoreError> {
        Ok(Page::empty())
    }
}

async fn with_repository(poems: FakePoemRepository) -> (Arc<FakeSearchIndex>, AppState) {
    let search_index = FakeSearchIndex::empty();
    let mut state = state(&search_index);
    state.poems = Arc::new(poems);
    (search_index, state)
}

#[tokio::test]
async fn a_former_poem_slug_redirects_to_the_kept_poem() {
    let (_es, state) = with_repository(FakePoemRepository {
        kept: Some("Abcd"),
        ..FakePoemRepository::default()
    })
    .await;
    let sent = send_request(crate::app(state), request("GET", "/v1/poems/TnKK")).await;
    assert_eq!(sent.status, StatusCode::MOVED_PERMANENTLY);
    assert_eq!(sent.header("location"), Some("/v1/poems/Abcd"));
}

#[tokio::test]
async fn a_former_poem_slug_keeps_the_requested_locale_in_its_redirect() {
    let (_es, state) = with_repository(FakePoemRepository {
        kept: Some("Abcd"),
        ..FakePoemRepository::default()
    })
    .await;
    let sent = send_request(
        crate::app(state),
        request("GET", "/v1/poems/TnKK?locale=en"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::MOVED_PERMANENTLY);
    assert_eq!(sent.header("location"), Some("/v1/poems/Abcd?locale=en"));
}

#[tokio::test]
async fn an_unknown_poem_slug_that_is_no_former_slug_is_a_404() {
    let (_es, state) = with_repository(FakePoemRepository::default()).await;
    let sent = send_request(crate::app(state), request("GET", "/v1/poems/TnKK")).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_poem_whose_verses_are_missing_is_invalid_poem_data_not_an_empty_poem() {
    let (_es, state) = with_repository(FakePoemRepository {
        verses: Some(Vec::new()),
        ..FakePoemRepository::default()
    })
    .await;
    let sent = send_request(crate::app(state), request("GET", "/v1/poems/TnKK")).await;
    assert_eq!(sent.status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(sent.json()["code"], "INVALID_POEM_DATA");
}

#[tokio::test]
async fn a_found_poem_returns_one_entry_per_stored_verse() {
    let (_es, state) = with_repository(FakePoemRepository {
        verses: Some(vec!["a*b".into(), "c".into(), "d*e".into()]),
        ..FakePoemRepository::default()
    })
    .await;
    let sent = send_request(crate::app(state), request("GET", "/v1/poems/TnKK")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.json()["data"]["verses"],
        serde_json::json!([["a", "b"], ["c"], ["d", "e"]])
    );
}

#[tokio::test]
async fn facets_for_a_hidden_poet_are_a_404() {
    let (_es, state) = with_repository(FakePoemRepository::default()).await;
    let sent = send_request(
        crate::app(state),
        request("GET", "/v1/poems/facets?poet=TnKK"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_former_poet_slug_redirects_to_the_kept_poet() {
    let search_index = FakeSearchIndex::empty();
    let mut state = state(&search_index);
    state.poets = Arc::new(FakePoetRepository { kept: Some("Abcd") });
    let sent = send_request(crate::app(state), request("GET", "/v1/poets/yoFB")).await;
    assert_eq!(sent.status, StatusCode::MOVED_PERMANENTLY);
    assert_eq!(sent.header("location"), Some("/v1/poets/Abcd"));
}

#[tokio::test]
async fn a_former_poet_slug_keeps_the_requested_locale_in_its_redirect() {
    let search_index = FakeSearchIndex::empty();
    let mut state = state(&search_index);
    state.poets = Arc::new(FakePoetRepository { kept: Some("Abcd") });
    let sent = send_request(
        crate::app(state),
        request("GET", "/v1/poets/yoFB?locale=en"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::MOVED_PERMANENTLY);
    assert_eq!(sent.header("location"), Some("/v1/poets/Abcd?locale=en"));
}

#[tokio::test]
async fn a_random_poem_is_its_slug_or_its_share_text_and_any_other_option_is_refused() {
    let (_es, state) = with_repository(with_random_poems(&[
        ("Abcd", "first*second"),
        ("Efgh", "first*second"),
    ]))
    .await;
    let app = crate::app(state);
    let slug = send_request(app.clone(), request("GET", "/v1/poems/random")).await;
    assert_eq!((slug.status, slug.body.as_str()), (StatusCode::OK, "Abcd"));
    let share_text = send_request(
        app.clone(),
        request("GET", "/v1/poems/random?option=shareText"),
    )
    .await;
    assert_eq!(
        (share_text.status, share_text.body.as_str()),
        (StatusCode::OK, "first\nsecond\n\nPoet")
    );
    let refused = send_request(app, request("GET", "/v1/poems/random?option=verse")).await;
    assert_eq!(refused.status, StatusCode::BAD_REQUEST);
    assert_eq!(
        refused.json()["detail"],
        "Invalid query parameter `option`: unknown variant `verse`, expected `slug` or `shareText`"
    );
}

#[tokio::test]
async fn a_random_share_text_skips_a_poem_with_no_two_part_verse() {
    let (_es, state) = with_repository(with_random_poems(&[
        ("Abcd", "alone"),
        ("Efgh", "first*second"),
    ]))
    .await;
    let sent = send_request(
        crate::app(state),
        request("GET", "/v1/poems/random?option=shareText"),
    )
    .await;
    assert_eq!(
        (sent.status, sent.body.as_str()),
        (StatusCode::OK, "first\nsecond\n\nPoet")
    );
}

#[tokio::test]
async fn a_random_share_text_gives_up_after_the_last_attempt() {
    let unusable: Vec<(&str, &str)> = (0..MAX_RANDOM_POEM_ATTEMPT_COUNT)
        .map(|_| ("Abcd", "alone"))
        .collect();
    let (_es, state) = with_repository(with_random_poems(&unusable)).await;
    let sent = send_request(
        crate::app(state),
        request("GET", "/v1/poems/random?option=shareText"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(sent.json()["detail"], "Failed to fetch random poem");
}

#[tokio::test]
async fn no_random_poem_at_all_is_a_500_not_an_empty_answer() {
    let (_es, state) = with_repository(FakePoemRepository::default()).await;
    let sent = send_request(crate::app(state), request("GET", "/v1/poems/random")).await;
    assert_eq!(sent.status, StatusCode::INTERNAL_SERVER_ERROR);
}

#[tokio::test(start_paused = true)]
async fn a_request_past_its_deadline_is_a_temporary_problem_not_a_hang() {
    let (_es, state) = with_repository(FakePoemRepository {
        stalled: true,
        ..FakePoemRepository::default()
    })
    .await;
    let sent = send_request(crate::app(state), request("GET", "/v1/poems/count")).await;
    assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(sent.header("retry-after"), Some("2"));
    assert_eq!(sent.json()["code"], "SERVICE_UNAVAILABLE");
}
