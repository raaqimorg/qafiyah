use std::sync::Arc;

use async_trait::async_trait;
use axum::http::StatusCode;

use crate::database::StoreError;
use crate::state::AppState;
use crate::test_support::{FakeSearchIndex, request, send, state};
use crate::translations::service::TranslationRepository;
use crate::translations::types::{TextRequest, Texts};

struct Translations {
    full: bool,
}

#[async_trait]
impl TranslationRepository for Translations {
    async fn published(&self, locale: &str) -> Result<bool, StoreError> {
        Ok(self.full && locale == "en")
    }

    async fn texts(&self, _: &str, _: &TextRequest) -> Result<Texts, StoreError> {
        Ok(Texts::default())
    }

    async fn published_locales(&self) -> Result<Vec<String>, StoreError> {
        Ok(if self.full {
            vec!["en".into()]
        } else {
            Vec::new()
        })
    }
}

fn with_translations(full: bool) -> AppState {
    let mut state = state(&FakeSearchIndex::empty());
    state.translations = Arc::new(Translations { full });
    state
}

#[tokio::test]
async fn locales_lists_the_published_locales() {
    let state = with_translations(true);
    let sent = send(crate::app(state), request("GET", "/v1/locales")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.json()["data"], serde_json::json!([{ "locale": "en" }]));
}

#[tokio::test]
async fn locales_is_empty_before_the_first_translation() {
    let state = with_translations(false);
    let sent = send(crate::app(state), request("GET", "/v1/locales")).await;
    assert_eq!(sent.json()["data"], serde_json::json!([]));
}
