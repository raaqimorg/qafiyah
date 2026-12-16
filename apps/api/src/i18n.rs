use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Deserializer, de};
use utoipa::ToSchema;

use crate::domain::translations::{DEFAULT_LOCALE, is_locale_code};
use crate::error::AppError;
use crate::state::AppState;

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

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Served {
    Arabic,
    Locale(String),
}

impl Served {
    pub fn locale(&self) -> Option<&str> {
        match self {
            Served::Arabic => None,
            Served::Locale(locale) => Some(locale),
        }
    }

    pub fn code(&self) -> &str {
        self.locale().unwrap_or(DEFAULT_LOCALE)
    }
}

pub async fn served(state: &AppState, requested: Option<&LocaleParam>) -> Result<Served, AppError> {
    let Some(requested) = requested.filter(|locale| locale.as_str() != DEFAULT_LOCALE) else {
        return Ok(Served::Arabic);
    };
    if state.translations.published(requested.as_str()).await? {
        tracing::Span::current().record("locale", requested.as_str());
        Ok(Served::Locale(requested.as_str().to_string()))
    } else {
        Ok(Served::Arabic)
    }
}

pub fn with_language<T: IntoResponse>(served: &Served, body: T) -> Response {
    let mut response = body.into_response();
    if let Ok(value) = HeaderValue::from_str(served.code()) {
        response
            .headers_mut()
            .insert(header::CONTENT_LANGUAGE, value);
    }
    response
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
    fn arabic_answers_in_arabic() {
        assert_eq!(Served::Arabic.code(), "ar");
        assert_eq!(Served::Locale("en".into()).code(), "en");
    }

    #[test]
    fn sets_content_language() {
        let response = with_language(&Served::Locale("en".into()), "body");
        assert_eq!(
            response
                .headers()
                .get(header::CONTENT_LANGUAGE)
                .map(HeaderValue::as_bytes),
            Some(b"en".as_slice())
        );
    }
}
