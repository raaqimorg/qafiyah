use crate::database::StoreError;

#[derive(Debug)]
pub struct Identity {
    pub provider: String,
    pub provider_uid: String,
    pub email: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug)]
pub struct Profile {
    pub id: i64,
    pub email: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum UpsertError {
    #[error("this email already belongs to a different account")]
    EmailTaken,
    #[error(transparent)]
    Store(#[from] StoreError),
}
