use std::collections::HashMap;

use async_trait::async_trait;

use crate::domain::StoreError;

pub const DEFAULT_LOCALE: &str = "ar";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum TermKind {
    Eras,
    Meters,
    Rhymes,
    Themes,
    Collections,
    PoemTypes,
}

impl TermKind {
    pub const ALL: [TermKind; 6] = [
        TermKind::Eras,
        TermKind::Meters,
        TermKind::Rhymes,
        TermKind::Themes,
        TermKind::Collections,
        TermKind::PoemTypes,
    ];
}

pub struct PoemText {
    pub title: String,
    pub translator: Option<String>,
    pub source: Option<String>,
    pub lines: Vec<String>,
}

pub struct PoetText {
    pub name: String,
    pub nickname: Option<String>,
    pub bio: Option<String>,
}

pub struct TermText {
    pub name: String,
    pub description: Option<String>,
}

pub struct EndingText {
    pub label: Option<String>,
    pub description: String,
}

#[async_trait]
pub trait TranslationRepository: Send + Sync {
    async fn published(&self, locale: &str) -> Result<bool, StoreError>;
    async fn published_locales(&self) -> Result<Vec<String>, StoreError>;
    async fn poem_text(&self, locale: &str, slug: &str) -> Result<Option<PoemText>, StoreError>;
    async fn poem_titles(
        &self,
        locale: &str,
        slugs: &[String],
    ) -> Result<HashMap<String, String>, StoreError>;
    async fn poet_texts(
        &self,
        locale: &str,
        slugs: &[String],
    ) -> Result<HashMap<String, PoetText>, StoreError>;
    async fn term_texts(
        &self,
        locale: &str,
        kind: TermKind,
    ) -> Result<HashMap<String, TermText>, StoreError>;
    async fn feeling_texts(&self, locale: &str) -> Result<HashMap<String, TermText>, StoreError>;
    async fn ending_texts(&self, locale: &str) -> Result<HashMap<String, EndingText>, StoreError>;
    async fn glosses(
        &self,
        locale: &str,
        words: &[String],
    ) -> Result<HashMap<String, String>, StoreError>;
    async fn verse_texts(
        &self,
        locale: &str,
        verses: &[(String, i32)],
    ) -> Result<HashMap<(String, i32), String>, StoreError>;
}

pub fn is_locale_code(raw: &str) -> bool {
    let (language, region) = match raw.split_once('-') {
        Some((language, region)) => (language, Some(region)),
        None => (raw, None),
    };
    let language_ok =
        (2..=3).contains(&language.len()) && language.bytes().all(|b| b.is_ascii_lowercase());
    let region_ok = region.is_none_or(|region| {
        (2..=8).contains(&region.len())
            && region
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    });
    language_ok && region_ok && raw != DEFAULT_LOCALE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_locale_code_is_a_lowercase_language_with_an_optional_region() {
        for good in ["en", "ja", "fil", "pt-br", "zh-hant"] {
            assert!(is_locale_code(good), "{good}");
        }
        for bad in [
            "",
            "e",
            "EN",
            "en-",
            "en_US",
            "english",
            "en-x",
            "en-abcdefghi",
            "a1",
        ] {
            assert!(!is_locale_code(bad), "{bad}");
        }
    }

    #[test]
    fn the_default_locale_is_never_a_translation_locale() {
        assert!(!is_locale_code(DEFAULT_LOCALE));
    }
}
