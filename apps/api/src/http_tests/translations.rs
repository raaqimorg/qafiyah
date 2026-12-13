use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use axum::http::StatusCode;

use crate::domain::StoreError;
use crate::domain::paging::{Cursor, Slice};
use crate::domain::translations::{
    EndingText, GlossedWord, Label, LocaleCounts, PageKind, PoemFilter, PoemText, PoetText,
    SlugLocales, TermKind, TermText, TranslatedEnding, TranslatedFeeling, TranslatedPoem,
    TranslatedPoemItem, TranslatedPoet, TranslatedPoetItem, TranslatedTerm, TranslatedVerse,
    TranslationRepository,
};
use crate::http_tests::empty_hits;
use crate::state::AppState;
use crate::test_support::{FakeEs, request, send, state};

struct Translations {
    full: bool,
}

fn label(slug: &str, name: &str) -> Label {
    Label {
        slug: slug.into(),
        name: name.into(),
    }
}

fn ending(ending: &str, parent: Option<&str>, slug: &str) -> TranslatedEnding {
    TranslatedEnding {
        ending: ending.into(),
        parent: parent.map(str::to_string),
        slug: slug.into(),
        label: None,
        description: format!("Words ending in {ending}"),
        words_count: 12,
        locales: vec!["en".into()],
    }
}

fn empty<T>() -> Slice<T, i32> {
    Slice::empty()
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

    async fn counts(&self) -> Result<Vec<LocaleCounts>, StoreError> {
        Ok(if self.full {
            vec![LocaleCounts {
                locale: "en".into(),
                poems: 1,
                poets: 1,
                ..LocaleCounts::default()
            }]
        } else {
            Vec::new()
        })
    }

    async fn alternates(
        &self,
        kind: PageKind,
        slug: &str,
    ) -> Result<Option<Vec<String>>, StoreError> {
        Ok(match (kind, slug) {
            (PageKind::Poems, "abcd") => Some(if self.full {
                vec!["en".into()]
            } else {
                Vec::new()
            }),
            _ => None,
        })
    }

    async fn poems(
        &self,
        _: &str,
        _: &PoemFilter,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<(Slice<TranslatedPoemItem, i32>, u32), StoreError> {
        if !self.full {
            return Ok((empty(), 0));
        }
        Ok((
            Slice {
                items: vec![TranslatedPoemItem {
                    id: 1,
                    slug: "abcd".into(),
                    title: "The Ode".into(),
                    poet: label("PAKT", "Zuhayr"),
                }],
                next: None,
                prev: None,
            },
            1,
        ))
    }

    async fn poem_slugs(
        &self,
        _: &str,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<(Slice<SlugLocales, i32>, u32), StoreError> {
        Ok((empty(), 0))
    }

    async fn poem(&self, _: &str, slug: &str) -> Result<Option<TranslatedPoem>, StoreError> {
        if !self.full || slug != "abcd" {
            return Ok(None);
        }
        Ok(Some(TranslatedPoem {
            slug: "abcd".into(),
            title: "The Ode".into(),
            lines: vec!["first half*second half".into(), "one line".into()],
            original_verse_count: 10,
            translator: None,
            source: Some("Our own".into()),
            poet: label("PAKT", "Zuhayr"),
            era: None,
            meter: Some(label("altawil", "The Long")),
            theme: None,
            rhyme: None,
            poem_type: None,
            original_title: "أمن أم أوفى".into(),
            original_poet_name: "زهير".into(),
            locales: vec!["en".into()],
        }))
    }

    async fn poets(
        &self,
        _: &str,
        _: Option<&str>,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<(Slice<TranslatedPoetItem, i32>, u32), StoreError> {
        Ok((empty(), 0))
    }

    async fn poet_slugs(&self, _: &str) -> Result<Vec<SlugLocales>, StoreError> {
        Ok(Vec::new())
    }

    async fn poet(&self, _: &str, _: &str) -> Result<Option<TranslatedPoet>, StoreError> {
        Ok(None)
    }

    async fn terms(&self, _: &str, kind: TermKind) -> Result<Vec<TranslatedTerm>, StoreError> {
        Ok(if self.full && kind == TermKind::Meters {
            vec![TranslatedTerm {
                slug: "altawil".into(),
                name: "The Long".into(),
                description: None,
                poems_count: 1,
                original_name: "الطويل".into(),
                locales: vec!["en".into()],
            }]
        } else {
            Vec::new()
        })
    }

    async fn feelings(&self, _: &str) -> Result<Vec<TranslatedFeeling>, StoreError> {
        Ok(Vec::new())
    }

    async fn feeling_verses(
        &self,
        _: &str,
        _: i32,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<Slice<TranslatedVerse, i32>, StoreError> {
        Ok(empty())
    }

    async fn endings(&self, _: &str) -> Result<Vec<TranslatedEnding>, StoreError> {
        Ok(if self.full {
            vec![
                ending("ة", None, "aaaa"),
                ending("رة", Some("ة"), "bbbb"),
                ending("ارة", Some("رة"), "cccc"),
            ]
        } else {
            Vec::new()
        })
    }

    async fn glossed_words(
        &self,
        _: &str,
        _: &str,
        _: Option<&Cursor<i32>>,
        _: u32,
    ) -> Result<Slice<GlossedWord, i32>, StoreError> {
        Ok(Slice {
            items: vec![
                GlossedWord {
                    rank: 1,
                    word: "سيارة".into(),
                    uses: 3,
                    final_uses: 1,
                    gloss: Some("car".into()),
                },
                GlossedWord {
                    rank: 2,
                    word: "زيارة".into(),
                    uses: 2,
                    final_uses: 0,
                    gloss: None,
                },
            ],
            next: None,
            prev: None,
        })
    }
}

async fn with_translations(full: bool) -> (FakeEs, AppState) {
    let es = FakeEs::serving(StatusCode::OK, empty_hits()).await;
    let mut state = state(&es);
    state.translations = Arc::new(Translations { full });
    (es, state)
}

#[tokio::test]
async fn no_translations_list_no_languages() {
    let (_es, state) = with_translations(false).await;
    let sent = send(crate::app(state), request("GET", "/v1/translations")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.json()["data"], serde_json::json!([]));
}

#[tokio::test]
async fn the_languages_carry_their_counts() {
    let (_es, state) = with_translations(true).await;
    let body = send(crate::app(state), request("GET", "/v1/translations"))
        .await
        .json();
    assert_eq!(body["data"][0]["locale"], "en");
    assert_eq!(body["data"][0]["counts"]["poems"], 1);
    assert_eq!(body["data"][0]["counts"]["words"], 0);
}

#[tokio::test]
async fn arabic_and_malformed_locales_are_bad_requests() {
    let (_es, state) = with_translations(true).await;
    for path in [
        "/v1/translations/ar/poems",
        "/v1/translations/EN/poems",
        "/v1/translations/english/poems/abcd",
        "/v1/translations/e/words",
        "/v1/translations/en_US/feelings",
    ] {
        let sent = send(crate::app(state.clone()), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
    }
}

#[tokio::test]
async fn a_translated_poem_carries_its_verses_and_original() {
    let (_es, state) = with_translations(true).await;
    let body = send(
        crate::app(state),
        request("GET", "/v1/translations/en/poems/abcd"),
    )
    .await
    .json();
    let poem = &body["data"];
    assert_eq!(poem["locale"], "en");
    assert_eq!(
        poem["verses"],
        serde_json::json!([["first half", "second half"], ["one line"]])
    );
    assert_eq!(poem["verseCount"], 2);
    assert_eq!(poem["originalVerseCount"], 10);
    assert_eq!(poem["original"]["title"], "أمن أم أوفى");
    assert_eq!(poem["meter"]["slug"], "altawil");
    assert!(poem.get("era").is_none());
    assert!(poem.get("translator").is_none());
    assert_eq!(poem["locales"], serde_json::json!(["en"]));
}

#[tokio::test]
async fn an_untranslated_poem_is_not_found() {
    let (_es, state) = with_translations(false).await;
    let sent = send(
        crate::app(state),
        request("GET", "/v1/translations/en/poems/abcd"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.json()["detail"], "Poem not found");
}

#[tokio::test]
async fn alternates_name_the_languages_of_an_arabic_page() {
    let (_es, state) = with_translations(true).await;
    let found = send(
        crate::app(state.clone()),
        request("GET", "/v1/translations/alternates/poems/abcd"),
    )
    .await;
    assert_eq!(found.json()["data"]["locales"], serde_json::json!(["en"]));
    let missing = send(
        crate::app(state.clone()),
        request("GET", "/v1/translations/alternates/poems/zzzz"),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
    let bad_kind = send(
        crate::app(state),
        request("GET", "/v1/translations/alternates/songs/abcd"),
    )
    .await;
    assert_eq!(bad_kind.status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn an_arabic_page_without_translations_has_no_alternates() {
    let (_es, state) = with_translations(false).await;
    let body = send(
        crate::app(state),
        request("GET", "/v1/translations/alternates/poems/abcd"),
    )
    .await
    .json();
    assert_eq!(body["data"]["locales"], serde_json::json!([]));
}

#[tokio::test]
async fn terms_are_listed_and_found_by_kind() {
    let (_es, state) = with_translations(true).await;
    let list = send(
        crate::app(state.clone()),
        request("GET", "/v1/translations/en/terms/meters"),
    )
    .await
    .json();
    assert_eq!(list["data"][0]["original"]["name"], "الطويل");
    let one = send(
        crate::app(state.clone()),
        request("GET", "/v1/translations/en/terms/meters/altawil"),
    )
    .await;
    assert_eq!(one.status, StatusCode::OK);
    let other_kind = send(
        crate::app(state.clone()),
        request("GET", "/v1/translations/en/terms/themes/altawil"),
    )
    .await;
    assert_eq!(other_kind.status, StatusCode::NOT_FOUND);
    let bad_kind = send(
        crate::app(state),
        request("GET", "/v1/translations/en/terms/songs"),
    )
    .await;
    assert_eq!(bad_kind.status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn an_ending_names_its_translated_neighbours() {
    let (_es, state) = with_translations(true).await;
    let list = send(
        crate::app(state.clone()),
        request("GET", "/v1/translations/en/words"),
    )
    .await
    .json();
    assert_eq!(list["data"].as_array().expect("data").len(), 1);
    let body = send(
        crate::app(state),
        request("GET", "/v1/translations/en/words/bbbb"),
    )
    .await
    .json();
    assert_eq!(body["data"]["ending"], "رة");
    assert_eq!(body["data"]["shorter"][0]["slug"], "aaaa");
    assert_eq!(body["data"]["longer"][0]["slug"], "cccc");
}

#[tokio::test]
async fn words_carry_a_gloss_only_when_one_exists() {
    let (_es, state) = with_translations(true).await;
    let body = send(
        crate::app(state),
        request("GET", "/v1/translations/en/words/aaaa/words"),
    )
    .await
    .json();
    assert_eq!(body["data"][0]["gloss"], "car");
    assert!(body["data"][1].get("gloss").is_none());
    assert_eq!(body["total"], 12);
}

#[tokio::test]
async fn an_unknown_query_parameter_is_a_bad_request() {
    let (_es, state) = with_translations(true).await;
    let sent = send(
        crate::app(state),
        request("GET", "/v1/translations/en/poems/abcd?lang=en"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn locales_lists_the_published_locales() {
    let (_es, state) = with_translations(true).await;
    let sent = send(crate::app(state), request("GET", "/v1/locales")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.json()["data"], serde_json::json!([{ "locale": "en" }]));
}

#[tokio::test]
async fn locales_is_empty_before_the_first_translation() {
    let (_es, state) = with_translations(false).await;
    let sent = send(crate::app(state), request("GET", "/v1/locales")).await;
    assert_eq!(sent.json()["data"], serde_json::json!([]));
}
