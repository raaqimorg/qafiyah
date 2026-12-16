use axum::Json;
use axum::extract::State;
use serde::{Deserialize, Serialize};

use crate::accounts::users;
use crate::accounts::users::types::{Identity, Profile};
use crate::http::error::AppError;
use crate::state::AppState;

#[derive(Deserialize)]
pub(crate) struct IdentityBody {
    provider: String,
    provider_uid: String,
    email: String,
    display_name: Option<String>,
    avatar_url: Option<String>,
}

impl From<IdentityBody> for Identity {
    fn from(body: IdentityBody) -> Self {
        Identity {
            provider: body.provider,
            provider_uid: body.provider_uid,
            email: body.email,
            display_name: body.display_name,
            avatar_url: body.avatar_url,
        }
    }
}

#[derive(Serialize)]
pub(crate) struct ProfileView {
    id: i64,
    email: String,
    display_name: Option<String>,
    avatar_url: Option<String>,
}

impl From<Profile> for ProfileView {
    fn from(profile: Profile) -> Self {
        ProfileView {
            id: profile.id,
            email: profile.email,
            display_name: profile.display_name,
            avatar_url: profile.avatar_url,
        }
    }
}

pub(crate) async fn upsert_user(
    State(state): State<AppState>,
    Json(identity): Json<IdentityBody>,
) -> Result<Json<ProfileView>, AppError> {
    match users::service::upsert(state.users.as_ref(), &identity.into()).await {
        Ok(profile) => Ok(Json(profile.into())),
        Err(users::types::UpsertError::EmailTaken) => Err(AppError::EmailTaken),
        Err(users::types::UpsertError::Store(e)) => Err(e.into()),
    }
}
