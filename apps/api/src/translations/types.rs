use std::collections::HashMap;

use serde::{Deserialize, Deserializer, Serialize, de};
use utoipa::ToSchema;

use crate::translations::service::{DEFAULT_LOCALE, is_locale_code};

#[derive(Serialize, ToSchema)]
pub struct LocaleItem {
    /// A language code to pass as `locale`.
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
    /// The language of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// The Arabic original.
    pub original: OriginalName,
}

#[derive(Serialize, ToSchema)]
pub struct TermTranslation {
    /// The language of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// A short explanation in that language.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// The Arabic original.
    pub original: OriginalName,
}

#[derive(Serialize, ToSchema)]
pub struct EndingTranslation {
    /// The language of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// A short name for the ending in that language.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// A short explanation in that language.
    pub description: String,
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
pub struct TextRequest {
    pub poem: Option<String>,
    pub poems: Vec<String>,
    pub poets: Vec<String>,
    pub terms: Vec<TermKind>,
    pub feelings: bool,
    pub endings: bool,
    pub words: Vec<String>,
    pub verses: Vec<(String, i32)>,
}

#[derive(Default)]
pub struct Texts {
    pub poem: Option<PoemText>,
    pub poems: HashMap<String, String>,
    pub poets: HashMap<String, PoetText>,
    pub terms: HashMap<TermKind, HashMap<String, TermText>>,
    pub feelings: HashMap<String, TermText>,
    pub endings: HashMap<String, EndingText>,
    pub glosses: HashMap<String, String>,
    pub verses: HashMap<(String, i32), String>,
}

pub struct PoemTranslation {
    pub locale: String,
    pub translator: Option<String>,
    pub source: Option<String>,
    pub original_title: String,
    pub original_poet_name: String,
}

const NOT_A_LOCALE: &str = "must be a lowercase language code such as `ar`, `en`, or `pt-br`";

#[derive(Debug, Clone, ToSchema)]
#[schema(value_type = String, pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en")]
pub struct LocaleParam(String);

impl LocaleParam {
    pub fn parse(raw: &str) -> Result<Self, String> {
        if raw == DEFAULT_LOCALE || is_locale_code(raw) {
            Ok(Self(raw.to_string()))
        } else {
            Err(NOT_A_LOCALE.to_string())
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de> Deserialize<'de> for LocaleParam {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

#[derive(Debug, Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct LocaleParams {
    /// A language from GET /locales, for the text in that language. Arabic when left out, `ar`, or a language that GET /locales does not list. The `Content-Language` header names the language returned.
    #[param(inline, example = "en")]
    pub locale: Option<LocaleParam>,
}

impl LocaleParams {
    pub fn query(&self) -> String {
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
    fn accepts_arabic_and_language_codes() {
        for good in ["ar", "en", "fr", "pt-br", "zh-hans"] {
            assert!(LocaleParam::parse(good).is_ok(), "{good}");
        }
    }

    #[test]
    fn refuses_what_is_not_a_language_code() {
        for bad in ["", "EN", "e", "en_US", "en-", "english", "../x"] {
            assert!(LocaleParam::parse(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn locale_params_take_only_a_language_code() {
        assert!(serde_html_form::from_str::<LocaleParams>("").is_ok());
        assert!(serde_html_form::from_str::<LocaleParams>("locale=en").is_ok());
        assert!(serde_html_form::from_str::<LocaleParams>("locale=EN").is_err());
        assert!(serde_html_form::from_str::<LocaleParams>("cursor=x").is_err());
    }
}
