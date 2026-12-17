use std::sync::Arc;

use async_trait::async_trait;
use axum::http::StatusCode;

use crate::database::StoreError;
use crate::features::translations::repository::TranslationRepository;
use crate::features::translations::types::{TranslationRequest, TranslationRows};
use crate::state::AppState;
use crate::test_support::{FakeSearchIndex, request, send_request, state};

struct Translations {
    full: bool,
}

#[async_trait]
impl TranslationRepository for Translations {
    async fn is_published(&self, locale: &str) -> Result<bool, StoreError> {
        Ok(self.full && locale == "en")
    }

    async fn list_translations(
        &self,
        _: &str,
        _: &TranslationRequest,
    ) -> Result<TranslationRows, StoreError> {
        Ok(TranslationRows::default())
    }

    async fn list_published_locales(&self) -> Result<Vec<String>, StoreError> {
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
    let sent = send_request(crate::app(state), request("GET", "/v1/locales")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.json()["data"], serde_json::json!([{ "locale": "en" }]));
}

#[tokio::test]
async fn locales_is_empty_before_the_first_translation() {
    let state = with_translations(false);
    let sent = send_request(crate::app(state), request("GET", "/v1/locales")).await;
    assert_eq!(sent.json()["data"], serde_json::json!([]));
}
