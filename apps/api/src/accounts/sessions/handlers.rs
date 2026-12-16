use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};

use crate::accounts::sessions::service;
use crate::accounts::users::handlers::ProfileView;
use crate::http::error::AppError;
use crate::state::AppState;

#[derive(Deserialize)]
pub(crate) struct UserRef {
    user_id: i64,
}

#[derive(Serialize)]
pub(crate) struct CreatedSession {
    id: String,
}

pub(crate) async fn create_session(
    State(state): State<AppState>,
    Json(body): Json<UserRef>,
) -> Result<Json<CreatedSession>, AppError> {
    let id = service::create(state.sessions.as_ref(), body.user_id).await?;
    Ok(Json(CreatedSession {
        id: service::encode_id(&id),
    }))
}

#[derive(Deserialize)]
pub(crate) struct SessionRef {
    id: String,
}

pub(crate) async fn resolve_session(
    State(state): State<AppState>,
    Json(body): Json<SessionRef>,
) -> Result<Json<ProfileView>, AppError> {
    let Some(id) = service::decode_id(&body.id) else {
        return Err(AppError::Unauthorized);
    };
    service::resolve(state.sessions.as_ref(), &id)
        .await?
        .map(|profile| Json(profile.into()))
        .ok_or(AppError::Unauthorized)
}

pub(crate) async fn delete_session(
    State(state): State<AppState>,
    Json(body): Json<SessionRef>,
) -> Result<StatusCode, AppError> {
    if let Some(id) = service::decode_id(&body.id) {
        service::delete(state.sessions.as_ref(), &id).await?;
    }
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn delete_all_sessions(
    State(state): State<AppState>,
    Json(body): Json<UserRef>,
) -> Result<StatusCode, AppError> {
    state.sessions.delete_all_for(body.user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}
