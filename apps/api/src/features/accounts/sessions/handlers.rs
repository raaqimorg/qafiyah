use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};

use crate::features::accounts::sessions::service;
use crate::features::accounts::users::types::User;
use crate::http::error::AppError;
use crate::state::AppState;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct UserIdBody {
    user_id: i64,
}

#[derive(Serialize)]
pub(crate) struct Session {
    id: String,
}

pub(crate) async fn create(
    State(state): State<AppState>,
    Json(body): Json<UserIdBody>,
) -> Result<Json<Session>, AppError> {
    let id = service::create_session(state.sessions.as_ref(), body.user_id).await?;
    Ok(Json(Session {
        id: service::encode_session_id(&id),
    }))
}

#[derive(Deserialize)]
pub(crate) struct SessionIdBody {
    id: String,
}

pub(crate) async fn get(
    State(state): State<AppState>,
    Json(body): Json<SessionIdBody>,
) -> Result<Json<User>, AppError> {
    let Some(id) = service::decode_session_id(&body.id) else {
        return Err(AppError::Unauthorized);
    };
    service::find_user_by_session(state.sessions.as_ref(), &id)
        .await?
        .map(Json)
        .ok_or(AppError::Unauthorized)
}

pub(crate) async fn delete(
    State(state): State<AppState>,
    Json(body): Json<SessionIdBody>,
) -> Result<StatusCode, AppError> {
    if let Some(id) = service::decode_session_id(&body.id) {
        service::delete_session(state.sessions.as_ref(), &id).await?;
    }
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn delete_all(
    State(state): State<AppState>,
    Json(body): Json<UserIdBody>,
) -> Result<StatusCode, AppError> {
    state.sessions.delete_by_user_id(body.user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}
