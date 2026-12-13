use std::collections::HashMap;

use async_trait::async_trait;

use crate::domain::StoreError;
use crate::domain::paging::{Cursor, Slice};

pub const DEFAULT_LOCALE: &str = "ar";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PageKind {
    Poems,
    Poets,
    Meters,
    Rhymes,
    Themes,
    Collections,
    Feelings,
    Words,
}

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

    pub fn of_page(kind: PageKind) -> Option<TermKind> {
        match kind {
            PageKind::Meters => Some(TermKind::Meters),
            PageKind::Rhymes => Some(TermKind::Rhymes),
            PageKind::Themes => Some(TermKind::Themes),
            PageKind::Collections => Some(TermKind::Collections),
            PageKind::Poems | PageKind::Poets | PageKind::Feelings | PageKind::Words => None,
        }
    }
}

#[derive(Default, Debug, PartialEq, Eq)]
pub struct LocaleCounts {
    pub locale: String,
    pub poems: u32,
    pub poets: u32,
    pub meters: u32,
    pub rhymes: u32,
    pub themes: u32,
    pub collections: u32,
    pub feelings: u32,
    pub words: u32,
}

impl LocaleCounts {
    pub fn is_empty(&self) -> bool {
        self.poems == 0
            && self.poets == 0
            && self.meters == 0
            && self.rhymes == 0
            && self.themes == 0
            && self.collections == 0
            && self.feelings == 0
            && self.words == 0
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Label {
    pub slug: String,
    pub name: String,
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

#[derive(Default)]
pub struct PoemFilter {
    pub poet: Option<String>,
    pub meter: Option<String>,
    pub rhyme: Option<String>,
    pub theme: Option<String>,
    pub collection: Option<String>,
}

pub struct TranslatedPoemItem {
    pub id: i32,
    pub slug: String,
    pub title: String,
    pub poet: Label,
}

pub struct TranslatedPoem {
    pub slug: String,
    pub title: String,
    pub lines: Vec<String>,
    pub original_verse_count: i32,
    pub translator: Option<String>,
    pub source: Option<String>,
    pub poet: Label,
    pub era: Option<Label>,
    pub meter: Option<Label>,
    pub theme: Option<Label>,
    pub rhyme: Option<Label>,
    pub poem_type: Option<Label>,
    pub original_title: String,
    pub original_poet_name: String,
    pub locales: Vec<String>,
}

pub struct TranslatedPoetItem {
    pub id: i32,
    pub slug: String,
    pub name: String,
    pub era: Option<Label>,
}

pub struct TranslatedPoet {
    pub slug: String,
    pub name: String,
    pub nickname: Option<String>,
    pub bio: Option<String>,
    pub era: Option<Label>,
    pub poems_count: u32,
    pub original_name: String,
    pub locales: Vec<String>,
}

#[derive(Clone)]
pub struct TranslatedTerm {
    pub slug: String,
    pub name: String,
    pub description: Option<String>,
    pub poems_count: u32,
    pub original_name: String,
    pub locales: Vec<String>,
}

#[derive(Clone)]
pub struct TranslatedFeeling {
    pub id: i32,
    pub slug: String,
    pub name: String,
    pub description: Option<String>,
    pub parent_slug: Option<String>,
    pub verse_count: u32,
    pub original_name: String,
    pub locales: Vec<String>,
}

pub struct TranslatedVerse {
    pub rank: i32,
    pub content: String,
    pub position: i32,
    pub poem: Label,
    pub poet: Label,
}

#[derive(Clone)]
pub struct TranslatedEnding {
    pub ending: String,
    pub parent: Option<String>,
    pub slug: String,
    pub label: Option<String>,
    pub description: String,
    pub words_count: u32,
    pub locales: Vec<String>,
}

pub struct GlossedWord {
    pub rank: i32,
    pub word: String,
    pub uses: i32,
    pub final_uses: i32,
    pub gloss: Option<String>,
}

pub struct SlugLocales {
    pub key: i32,
    pub slug: String,
    pub locales: Vec<String>,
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
    async fn counts(&self) -> Result<Vec<LocaleCounts>, StoreError>;
    async fn alternates(
        &self,
        kind: PageKind,
        slug: &str,
    ) -> Result<Option<Vec<String>>, StoreError>;
    async fn poems(
        &self,
        locale: &str,
        filter: &PoemFilter,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<(Slice<TranslatedPoemItem, i32>, u32), StoreError>;
    async fn poem_slugs(
        &self,
        locale: &str,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<(Slice<SlugLocales, i32>, u32), StoreError>;
    async fn poem(&self, locale: &str, slug: &str) -> Result<Option<TranslatedPoem>, StoreError>;
    async fn poets(
        &self,
        locale: &str,
        era: Option<&str>,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<(Slice<TranslatedPoetItem, i32>, u32), StoreError>;
    async fn poet_slugs(&self, locale: &str) -> Result<Vec<SlugLocales>, StoreError>;
    async fn poet(&self, locale: &str, slug: &str) -> Result<Option<TranslatedPoet>, StoreError>;
    async fn terms(&self, locale: &str, kind: TermKind) -> Result<Vec<TranslatedTerm>, StoreError>;
    async fn feelings(&self, locale: &str) -> Result<Vec<TranslatedFeeling>, StoreError>;
    async fn feeling_verses(
        &self,
        locale: &str,
        feeling_id: i32,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Slice<TranslatedVerse, i32>, StoreError>;
    async fn endings(&self, locale: &str) -> Result<Vec<TranslatedEnding>, StoreError>;
    async fn glossed_words(
        &self,
        locale: &str,
        ending: &str,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Slice<GlossedWord, i32>, StoreError>;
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

    #[test]
    fn only_term_kinds_with_pages_map_from_page_kinds() {
        assert_eq!(TermKind::of_page(PageKind::Meters), Some(TermKind::Meters));
        assert_eq!(TermKind::of_page(PageKind::Poems), None);
    }

    #[test]
    fn counts_with_nothing_in_them_are_empty() {
        assert!(LocaleCounts::default().is_empty());
        assert!(
            !LocaleCounts {
                words: 1,
                ..LocaleCounts::default()
            }
            .is_empty()
        );
    }
}
