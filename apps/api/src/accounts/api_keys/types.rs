use chrono::{DateTime, Utc};

use crate::accounts::api_keys::service::MAX_ACTIVE_KEYS_PER_USER;
use crate::database::StoreError;

pub struct RawKey {
    pub value: String,
    pub prefix: String,
    pub hash: [u8; 32],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Caller {
    pub key_id: i64,
    pub user_id: i64,
    pub requests: u32,
    pub burst: u32,
    pub ip_ceiling: Option<u32>,
}

#[derive(Debug, thiserror::Error)]
pub enum KeyError {
    #[error("at most {} active keys per user", MAX_ACTIVE_KEYS_PER_USER)]
    TooMany,
    #[error("no user with this id")]
    NoSuchUser,
    #[error(transparent)]
    Store(#[from] StoreError),
}

pub struct KeyRecord {
    pub id: i64,
    pub prefix: String,
    pub label: Option<String>,
    pub created_at: DateTime<Utc>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub requests_this_hour: i64,
}

pub struct PlanView {
    pub plan: String,
    pub requests: i32,
    pub burst: i32,
    pub used: i64,
}
