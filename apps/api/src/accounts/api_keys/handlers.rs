use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};

use crate::accounts::api_keys;
use crate::accounts::api_keys::types::{KeyError, KeyRecord};
use crate::http::error::{AppError, Resource};
use crate::http::extract::SafePath;
use crate::state::AppState;

#[derive(Serialize)]
struct KeySummary {
    id: i64,
    prefix: String,
    label: Option<String>,
    created_at: String,
    last_used_at: Option<String>,
    requests_this_hour: i64,
}

fn instant(at: DateTime<Utc>) -> String {
    at.to_rfc3339_opts(SecondsFormat::Secs, true)
}

impl From<KeyRecord> for KeySummary {
    fn from(key: KeyRecord) -> Self {
        KeySummary {
            id: key.id,
            prefix: key.prefix,
            label: key.label,
            created_at: instant(key.created_at),
            last_used_at: key.last_used_at.map(instant),
            requests_this_hour: key.requests_this_hour,
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct CreateKey {
    user_id: i64,
    label: Option<String>,
}

#[derive(Serialize)]
pub(crate) struct CreatedKey {
    value: String,
    prefix: String,
}

#[derive(Deserialize)]
pub(crate) struct RevokeKey {
    user_id: i64,
    key_id: i64,
}

#[derive(Serialize)]
pub(crate) struct AccountView {
    plan: String,
    requests: i32,
    burst: i32,
    used: i64,
    keys: Vec<KeySummary>,
}

pub(crate) async fn list_keys(
    State(state): State<AppState>,
    SafePath(user_id): SafePath<i64>,
) -> Result<Json<AccountView>, AppError> {
    let plan = state
        .api_keys
        .plan_for(user_id)
        .await?
        .ok_or(AppError::NotFound(Resource::Account))?;
    let keys = state
        .api_keys
        .active_for(user_id)
        .await?
        .into_iter()
        .map(KeySummary::from)
        .collect();
    Ok(Json(AccountView {
        plan: plan.plan,
        requests: plan.requests,
        burst: plan.burst,
        used: plan.used,
        keys,
    }))
}

pub(crate) async fn create_key(
    State(state): State<AppState>,
    Json(body): Json<CreateKey>,
) -> Result<Json<CreatedKey>, AppError> {
    match api_keys::service::create_for(
        state.api_keys.as_ref(),
        body.user_id,
        body.label.as_deref(),
    )
    .await
    {
        Ok(key) => Ok(Json(CreatedKey {
            value: key.value,
            prefix: key.prefix,
        })),
        Err(KeyError::TooMany) => Err(AppError::TooManyKeys),
        Err(KeyError::NoSuchUser) => Err(AppError::NotFound(Resource::Account)),
        Err(KeyError::Store(e)) => Err(e.into()),
    }
}

pub(crate) async fn revoke_key(
    State(state): State<AppState>,
    Json(body): Json<RevokeKey>,
) -> Result<StatusCode, AppError> {
    if state.api_keys.revoke(body.user_id, body.key_id).await? {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(AppError::NotFound(Resource::ApiKey))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_is_listed_with_utc_timestamps_to_the_second() {
        let created = DateTime::from_timestamp(1_791_116_658, 123_000_000).expect("an instant");
        let listed = serde_json::to_value(KeySummary::from(KeyRecord {
            id: 7,
            prefix: "qaf_abcd1234".into(),
            label: None,
            created_at: created,
            last_used_at: None,
            requests_this_hour: 3,
        }))
        .expect("serializable");
        assert_eq!(listed["created_at"], "2026-10-04T12:24:18Z");
        assert!(listed["last_used_at"].is_null());
        assert_eq!(listed["requests_this_hour"], 3);
    }
}
