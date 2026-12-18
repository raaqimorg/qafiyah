use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use serde::Deserialize;

use crate::features::accounts::api_keys;
use crate::features::accounts::api_keys::types::{AccountSummary, ApiKeyError, NewApiKey};
use crate::http::error::{AppError, Resource};
use crate::http::extract::{SafePath, SafeQuery};
use crate::state::AppState;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CreateApiKeyBody {
    user_id: i64,
    label: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DeleteApiKeyParams {
    user_id: i64,
}

pub(crate) async fn get(
    State(state): State<AppState>,
    SafePath(user_id): SafePath<i64>,
) -> Result<Json<AccountSummary>, AppError> {
    let plan = state
        .api_keys
        .find_plan_by_user_id(user_id)
        .await?
        .ok_or(AppError::NotFound(Resource::User))?;
    let api_keys = state.api_keys.list_active_by_user_id(user_id).await?;
    Ok(Json(AccountSummary {
        plan: plan.name,
        hourly_request_limit: plan.hourly_request_limit,
        per_second_request_limit: plan.per_second_request_limit,
        hourly_request_count: plan.hourly_request_count,
        api_keys,
    }))
}

pub(crate) async fn create(
    State(state): State<AppState>,
    Json(body): Json<CreateApiKeyBody>,
) -> Result<Json<NewApiKey>, AppError> {
    match api_keys::service::create_api_key(
        state.api_keys.as_ref(),
        body.user_id,
        body.label.as_deref(),
    )
    .await
    {
        Ok(api_key) => Ok(Json(api_key)),
        Err(ApiKeyError::TooManyApiKeys) => Err(AppError::TooManyApiKeys),
        Err(ApiKeyError::UserNotFound) => Err(AppError::NotFound(Resource::User)),
        Err(ApiKeyError::Store(e)) => Err(e.into()),
    }
}

pub(crate) async fn delete(
    State(state): State<AppState>,
    SafePath(api_key_id): SafePath<i64>,
    SafeQuery(params): SafeQuery<DeleteApiKeyParams>,
) -> Result<StatusCode, AppError> {
    if state
        .api_keys
        .update_revoked_at(params.user_id, api_key_id)
        .await?
    {
        state.api_key_cache.remove_api_key(api_key_id);
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(AppError::NotFound(Resource::ApiKey))
    }
}

#[cfg(test)]
mod tests {
    use chrono::DateTime;

    use crate::features::accounts::api_keys::types::ApiKeySummary;

    #[test]
    fn an_api_key_is_listed_with_utc_timestamps_to_the_second() {
        let created = DateTime::from_timestamp(1_791_116_658, 123_000_000).expect("an instant");
        let listed = serde_json::to_value(ApiKeySummary {
            id: 7,
            prefix: "qaf_abcd1234".into(),
            label: None,
            created_at: created,
            last_used_at: None,
            hourly_request_count: 3,
        })
        .expect("serializable");
        assert_eq!(listed["createdAt"], "2026-10-04T12:24:18Z");
        assert!(listed["lastUsedAt"].is_null());
        assert_eq!(listed["hourlyRequestCount"], 3);
    }
}
