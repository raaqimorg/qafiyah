use axum::Json;
use axum::extract::State;
use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};

use crate::http::error::AppError;
use crate::http::extract::{NoParams, SafeQuery};
use crate::http::response::ListResponse;
use crate::site::openapi::ListErrors;
use crate::state::AppState;
use crate::translations::service::DEFAULT_LOCALE;
use crate::translations::types::{LocaleItem, LocaleParam};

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

#[utoipa::path(
    get,
    path = "/locales",
    tag = "locales",
    operation_id = "locales.list",
    description = "The languages, other than Arabic, that every poem, poet, term, and feeling is translated into. Pass one as `locale` to a read route to get its text in that language. Empty until the first translation is added.",
    responses(
        (status = 200, description = "Every published language.", body = ListResponse<LocaleItem>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListResponse<LocaleItem>>, AppError> {
    let data: Vec<LocaleItem> = state
        .translations
        .published_locales()
        .await?
        .into_iter()
        .map(|locale| LocaleItem { locale })
        .collect();
    crate::observability::logging::record_result_count(
        u64::try_from(data.len()).unwrap_or(u64::MAX),
    );
    Ok(Json(ListResponse { data }))
}

#[cfg(test)]
mod tests {
    use super::*;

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
