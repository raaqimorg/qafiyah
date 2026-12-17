use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Serialize, Serializer};

use crate::database::StoreError;
use crate::features::accounts::api_keys::service::MAX_ACTIVE_API_KEYS_PER_USER;

#[derive(Serialize)]
pub struct NewApiKey {
    pub value: String,
    pub prefix: String,
    #[serde(skip)]
    pub hash: [u8; 32],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ApiKeyClient {
    pub api_key_id: i64,
    pub user_id: i64,
    pub hourly_request_limit: u32,
    pub per_second_request_limit: u32,
    pub hourly_ip_request_limit: Option<u32>,
}

#[derive(Debug, thiserror::Error)]
pub enum ApiKeyError {
    #[error("at most {} active API keys per user", MAX_ACTIVE_API_KEYS_PER_USER)]
    TooManyApiKeys,
    #[error("no user with this id")]
    UserNotFound,
    #[error(transparent)]
    Store(#[from] StoreError),
}

fn format_timestamp<S: Serializer>(at: &DateTime<Utc>, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_str(&at.to_rfc3339_opts(SecondsFormat::Secs, true))
}

fn format_optional_timestamp<S: Serializer>(
    at: &Option<DateTime<Utc>>,
    serializer: S,
) -> Result<S::Ok, S::Error> {
    match at {
        Some(at) => format_timestamp(at, serializer),
        None => serializer.serialize_none(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiKeySummary {
    pub id: i64,
    pub prefix: String,
    pub label: Option<String>,
    #[serde(serialize_with = "format_timestamp")]
    pub created_at: DateTime<Utc>,
    #[serde(serialize_with = "format_optional_timestamp")]
    pub last_used_at: Option<DateTime<Utc>>,
    pub hourly_request_count: i64,
}

pub struct Plan {
    pub name: String,
    pub hourly_request_limit: i32,
    pub per_second_request_limit: i32,
    pub hourly_request_count: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountSummary {
    pub plan: String,
    pub hourly_request_limit: i32,
    pub per_second_request_limit: i32,
    pub hourly_request_count: i64,
    pub api_keys: Vec<ApiKeySummary>,
}
