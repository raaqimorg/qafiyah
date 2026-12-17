use axum::Router;
use axum::extract::{OriginalUri, Request, State};
use axum::http::{HeaderValue, header};
use axum::middleware::{Next, from_fn_with_state};
use axum::response::Response;
use axum::routing::{delete, get, post};

use crate::features::accounts::api_keys::service::API_KEY_HEADER;
use crate::features::accounts::{api_keys, sessions, users};
use crate::http::cache::NO_STORE_CACHE_CONTROL;
use crate::http::error::AppError;
use crate::state::AppState;

pub const ACCOUNT_PREFIX: &str = "/account";

async fn require_internal_api_key(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let presented = request
        .headers()
        .get(API_KEY_HEADER)
        .and_then(|value| value.to_str().ok());
    if !state.static_api_keys.is_internal(presented) {
        let path = request.extensions().get::<OriginalUri>().map_or_else(
            || request.uri().path().to_string(),
            |uri| uri.path().to_string(),
        );
        return AppError::Unauthorized.render_at(&path);
    }
    let mut response = next.run(request).await;
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(NO_STORE_CACHE_CONTROL),
    );
    response
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/users", post(users::handlers::upsert))
        .route("/users/{id}/api-keys", get(api_keys::handlers::get))
        .route("/api-keys", post(api_keys::handlers::create))
        .route("/api-keys/{id}", delete(api_keys::handlers::delete))
        .route(
            "/sessions",
            post(sessions::handlers::create).delete(sessions::handlers::delete_all),
        )
        .route("/sessions/resolve", post(sessions::handlers::get))
        .route("/sessions/revoke", post(sessions::handlers::delete))
}

pub fn with_internal_api_key_guard(router: Router<AppState>, state: AppState) -> Router<AppState> {
    router.layer(from_fn_with_state(state, require_internal_api_key))
}
