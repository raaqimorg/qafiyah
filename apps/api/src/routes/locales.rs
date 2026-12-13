use axum::Json;
use axum::extract::State;

use crate::contract::locales::LocaleItem;
use crate::envelope::ListEnvelope;
use crate::error::AppError;
use crate::extract::SafeQuery;
use crate::openapi::ListErrors;
use crate::params::NoParams;
use crate::state::AppState;

#[utoipa::path(
    get,
    path = "/locales",
    tag = "locales",
    operation_id = "locales.list",
    description = "The languages, other than Arabic, that every poem, poet, term, and feeling is translated into. Pass one as `locale` to a read route to get its text in that language. Empty until the first translation is added.",
    responses(
        (status = 200, description = "Every published language.", body = ListEnvelope<LocaleItem>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<LocaleItem>>, AppError> {
    let data: Vec<LocaleItem> = state
        .translations
        .published_locales()
        .await?
        .into_iter()
        .map(|locale| LocaleItem { locale })
        .collect();
    crate::log::record_results(u64::try_from(data.len()).unwrap_or(u64::MAX));
    Ok(Json(ListEnvelope { data }))
}
