use axum::Json;
use axum::extract::State;

use crate::features::site::openapi::ListErrors;
use crate::features::translations::service::DEFAULT_LOCALE;
use crate::features::translations::types::{Locale, LocaleSummary, ResponseLocale};
use crate::http::error::AppError;
use crate::http::extract::{NoParams, SafeQuery};
use crate::http::response::ListResponse;
use crate::state::AppState;

pub async fn resolve_response_locale(
    state: &AppState,
    requested: Option<&Locale>,
) -> Result<ResponseLocale, AppError> {
    let Some(requested) = requested.filter(|locale| locale.as_str() != DEFAULT_LOCALE) else {
        return Ok(ResponseLocale::Arabic);
    };
    if state.translations.is_published(requested.as_str()).await? {
        tracing::Span::current().record("locale", requested.as_str());
        Ok(ResponseLocale::Translated(requested.as_str().to_string()))
    } else {
        Ok(ResponseLocale::Arabic)
    }
}

#[utoipa::path(
    get,
    path = "/locales",
    tag = "locales",
    operation_id = "locales.list",
    summary = "List locales",
    description = "The locales, other than Arabic, that every poem, poet, term, and feeling is translated into. Pass one as `locale` to a read route to get its text in that locale. Empty until the first translation is added.",
    responses(
        (status = 200, description = "Every published locale.", body = ListResponse<LocaleSummary>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListResponse<LocaleSummary>>, AppError> {
    let data: Vec<LocaleSummary> = state
        .translations
        .list_published_locales()
        .await?
        .into_iter()
        .map(|locale| LocaleSummary { locale })
        .collect();
    crate::observability::logging::record_result_count(
        u64::try_from(data.len()).unwrap_or(u64::MAX),
    );
    Ok(Json(ListResponse { data }))
}
