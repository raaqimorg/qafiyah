use axum::Router;
use axum::extract::{OriginalUri, Request, State};
use axum::http::{HeaderValue, header};
use axum::middleware::{Next, from_fn_with_state};
use axum::response::Response;
use axum::routing::{get, post};

use crate::accounts::api_keys::handlers::{create_key, list_keys, revoke_key};
use crate::accounts::api_keys::service::API_KEY_HEADER;
use crate::accounts::api_keys::static_keys::Keys;
use crate::accounts::sessions::handlers::{
    create_session, delete_all_sessions, delete_session, resolve_session,
};
use crate::accounts::users::handlers::upsert_user;
use crate::http::cache::NO_STORE_CACHE_CONTROL;
use crate::http::error::AppError;
use crate::state::AppState;

pub const ACCOUNT_PREFIX: &str = "/account";

fn is_internal(keys: &Keys, presented: Option<&str>) -> bool {
    keys.is_internal(presented)
}

async fn guard(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let presented = request
        .headers()
        .get(API_KEY_HEADER)
        .and_then(|value| value.to_str().ok());
    if !is_internal(&state.keys, presented) {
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
        .route("/users", post(upsert_user))
        .route("/users/{id}/keys", get(list_keys))
        .route("/keys", post(create_key))
        .route("/keys/revoke", post(revoke_key))
        .route(
            "/sessions",
            post(create_session).delete(delete_all_sessions),
        )
        .route("/sessions/resolve", post(resolve_session))
        .route("/sessions/revoke", post(delete_session))
}

pub fn wrap(router: Router<AppState>, state: AppState) -> Router<AppState> {
    router.layer(from_fn_with_state(state, guard))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keys() -> Keys {
        Keys::new(Some("internal".into()), Some("full".into()))
    }

    #[test]
    fn the_internal_key_is_accepted() {
        assert!(is_internal(&keys(), Some("internal")));
    }

    #[test]
    fn the_full_key_is_refused() {
        assert!(!is_internal(&keys(), Some("full")));
    }

    #[test]
    fn everything_else_is_refused() {
        assert!(!is_internal(&keys(), Some("qaf_some_users_key")));
        assert!(!is_internal(&keys(), Some("")));
        assert!(!is_internal(&keys(), None));
    }
}
