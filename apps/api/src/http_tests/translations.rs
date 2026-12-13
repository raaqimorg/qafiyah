use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use axum::http::StatusCode;

use crate::domain::StoreError;
use crate::domain::translations::{
    EndingText, PoemText, PoetText, TermKind, TermText, TranslationRepository,
};
use crate::state::AppState;
use crate::test_support::{FakeSearch, request, send, state};

struct Translations {
    full: bool,
}

#[async_trait]
impl TranslationRepository for Translations {
    async fn published(&self, locale: &str) -> Result<bool, StoreError> {
        Ok(self.full && locale == "en")
    }

    async fn poem_text(&self, _: &str, _: &str) -> Result<Option<PoemText>, StoreError> {
        Ok(None)
    }

    async fn poem_titles(
        &self,
        _: &str,
        _: &[String],
    ) -> Result<HashMap<String, String>, StoreError> {
        Ok(HashMap::new())
    }

    async fn poet_texts(
        &self,
        _: &str,
        _: &[String],
    ) -> Result<HashMap<String, PoetText>, StoreError> {
        Ok(HashMap::new())
    }

    async fn term_texts(
        &self,
        _: &str,
        _: TermKind,
    ) -> Result<HashMap<String, TermText>, StoreError> {
        Ok(HashMap::new())
    }

    async fn feeling_texts(&self, _: &str) -> Result<HashMap<String, TermText>, StoreError> {
        Ok(HashMap::new())
    }

    async fn ending_texts(&self, _: &str) -> Result<HashMap<String, EndingText>, StoreError> {
        Ok(HashMap::new())
    }

    async fn glosses(&self, _: &str, _: &[String]) -> Result<HashMap<String, String>, StoreError> {
        Ok(HashMap::new())
    }

    async fn verse_texts(
        &self,
        _: &str,
        _: &[(String, i32)],
    ) -> Result<HashMap<(String, i32), String>, StoreError> {
        Ok(HashMap::new())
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
    let mut state = state(&FakeSearch::empty());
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
