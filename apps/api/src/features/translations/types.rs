use std::collections::HashMap;

use serde::{Deserialize, Deserializer, Serialize, de};
use utoipa::ToSchema;

use crate::features::taxonomies::types::Taxonomy;
use crate::features::translations::service::{DEFAULT_LOCALE, is_locale_code};

#[derive(Serialize, ToSchema)]
pub struct LocaleSummary {
    /// A locale code to pass as `locale`.
    #[schema(example = "en")]
    pub locale: String,
}

#[derive(Serialize, ToSchema)]
pub struct OriginalName {
    /// The name in Arabic.
    #[schema(example = "الطويل")]
    pub name: String,
}

#[derive(Serialize, ToSchema)]
pub struct NameTranslation {
    /// The locale of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// The Arabic original.
    pub original: OriginalName,
}

#[derive(Serialize, ToSchema)]
pub struct TermTranslation {
    /// The locale of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// A short explanation in that locale.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// The Arabic original.
    pub original: OriginalName,
}

#[derive(Serialize, ToSchema)]
pub struct WordEndingTranslation {
    /// The locale of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// A short name for the word ending in that locale.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// A short explanation in that locale.
    pub description: String,
}

pub struct PoemTranslationRow {
    pub title: String,
    pub translator: Option<String>,
    pub source: Option<String>,
    pub verses: Vec<String>,
}

pub struct PoetTranslationRow {
    pub name: String,
    pub nickname: Option<String>,
    pub biography: Option<String>,
}

pub struct TermTranslationRow {
    pub name: String,
    pub description: Option<String>,
}

pub struct WordEndingTranslationRow {
    pub label: Option<String>,
    pub description: String,
}

#[derive(Default)]
pub struct TranslationRequest {
    pub poem: Option<String>,
    pub poems: Vec<String>,
    pub poets: Vec<String>,
    pub terms: Vec<Taxonomy>,
    pub has_feelings: bool,
    pub has_word_endings: bool,
    pub words: Vec<String>,
    pub verses: Vec<(String, i32)>,
}

#[derive(Default)]
pub struct TranslationRows {
    pub poem: Option<PoemTranslationRow>,
    pub poems: HashMap<String, String>,
    pub poets: HashMap<String, PoetTranslationRow>,
    pub terms: HashMap<Taxonomy, HashMap<String, TermTranslationRow>>,
    pub feelings: HashMap<String, TermTranslationRow>,
    pub word_endings: HashMap<String, WordEndingTranslationRow>,
    pub meanings: HashMap<String, String>,
    pub verses: HashMap<(String, i32), String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ResponseLocale {
    Arabic,
    Translated(String),
}

impl ResponseLocale {
    pub fn locale(&self) -> Option<&str> {
        match self {
            ResponseLocale::Arabic => None,
            ResponseLocale::Translated(locale) => Some(locale),
        }
    }

    pub fn code(&self) -> &str {
        self.locale().unwrap_or(DEFAULT_LOCALE)
    }
}

const NOT_A_LOCALE_CODE: &str = "must be a lowercase locale code such as `ar`, `en`, or `pt-br`";

#[derive(Debug, Clone, ToSchema)]
#[schema(value_type = String, pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en")]
pub struct Locale(String);

impl Locale {
    pub fn parse(raw: &str) -> Result<Self, String> {
        if raw == DEFAULT_LOCALE || is_locale_code(raw) {
            Ok(Self(raw.to_string()))
        } else {
            Err(NOT_A_LOCALE_CODE.to_string())
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de> Deserialize<'de> for Locale {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

#[derive(Debug, Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct LocaleParams {
    /// A locale from GET /locales, for the text in that locale. Arabic when left out, `ar`, or a locale that GET /locales does not list. The `Content-Language` header names the locale returned.
    #[param(inline, example = "en")]
    pub locale: Option<Locale>,
}

impl LocaleParams {
    pub fn to_query_string(&self) -> String {
        self.locale
            .as_ref()
            .map(|locale| format!("?locale={}", locale.as_str()))
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {

    use super::*;

    #[test]
    fn arabic_answers_in_arabic() {
        assert_eq!(ResponseLocale::Arabic.code(), "ar");
        assert_eq!(ResponseLocale::Translated("en".into()).code(), "en");
    }

    #[test]
    fn accepts_arabic_and_locale_codes() {
        for good in ["ar", "en", "fr", "pt-br", "zh-hans"] {
            assert!(Locale::parse(good).is_ok(), "{good}");
        }
    }

    #[test]
    fn refuses_what_is_not_a_locale_code() {
        for bad in ["", "EN", "e", "en_US", "en-", "english", "../x"] {
            assert!(Locale::parse(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn locale_params_take_only_a_locale_code() {
        assert!(serde_html_form::from_str::<LocaleParams>("").is_ok());
        assert!(serde_html_form::from_str::<LocaleParams>("locale=en").is_ok());
        assert!(serde_html_form::from_str::<LocaleParams>("locale=EN").is_err());
        assert!(serde_html_form::from_str::<LocaleParams>("cursor=x").is_err());
    }
}
