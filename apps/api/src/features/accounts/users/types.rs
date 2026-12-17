use serde::Serialize;

use crate::database::StoreError;

#[derive(Debug)]
pub struct Identity {
    pub provider: String,
    pub provider_user_id: String,
    pub email: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct User {
    pub id: i64,
    pub email: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum UserError {
    #[error("this email already belongs to a different user")]
    EmailTaken,
    #[error(transparent)]
    Store(#[from] StoreError),
}
