use axum::Json;
use axum::extract::State;
use serde::Deserialize;

use crate::features::accounts::users;
use crate::features::accounts::users::types::{Identity, User};
use crate::http::error::AppError;
use crate::state::AppState;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UpsertUserBody {
    provider: String,
    provider_user_id: String,
    email: String,
    display_name: Option<String>,
    avatar_url: Option<String>,
}

impl From<UpsertUserBody> for Identity {
    fn from(body: UpsertUserBody) -> Self {
        Identity {
            provider: body.provider,
            provider_user_id: body.provider_user_id,
            email: body.email,
            display_name: body.display_name,
            avatar_url: body.avatar_url,
        }
    }
}

pub(crate) async fn upsert(
    State(state): State<AppState>,
    Json(identity): Json<UpsertUserBody>,
) -> Result<Json<User>, AppError> {
    match users::service::upsert_user(state.users.as_ref(), &identity.into()).await {
        Ok(user) => Ok(Json(user)),
        Err(users::types::UserError::EmailTaken) => Err(AppError::EmailTaken),
        Err(users::types::UserError::Store(e)) => Err(e.into()),
    }
}
