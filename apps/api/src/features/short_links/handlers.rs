use axum::Router;
use axum::response::Response;
use axum::routing::get;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde::Deserialize;

use crate::features::site::handlers::PRODUCTION_SITE_URL;
use crate::http::cache::NO_STORE_CACHE_CONTROL;
use crate::http::error::{AppError, ProblemDetails};
use crate::http::extract::SafeQuery;
use crate::http::response::redirect;
use crate::state::AppState;

pub const X_PROFILE_URL: &str = "https://x.com/qafiyahx";
pub const TELEGRAM_URL: &str = "https://t.me/qafiyahx";
pub const GITHUB_URL: &str = "https://github.com/raaqimorg/qafiyah";
pub const RAAQIM_URL: &str = "https://raaqim.org";
pub const X_SHARE_INTENT_URL: &str = "https://x.com/intent/tweet";

const URI_COMPONENT: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'!')
    .remove(b'~')
    .remove(b'*')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')');

fn x_share_intent_url(path: Option<&str>) -> Option<String> {
    let path = path?;
    if !path.starts_with('/') || path.starts_with("//") {
        return None;
    }
    let without_query = path.split(['?', '#']).next().unwrap_or(path);
    let rest = without_query.strip_prefix("/poems/")?;
    if rest.is_empty() || rest.contains('/') {
        return None;
    }
    let poem_url = format!("{PRODUCTION_SITE_URL}{without_query}");
    Some(format!(
        "{X_SHARE_INTENT_URL}?url={}",
        utf8_percent_encode(&poem_url, URI_COMPONENT)
    ))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct XShareParams {
    path: Option<String>,
}

async fn redirect_to_x_share(
    SafeQuery(params): SafeQuery<XShareParams>,
) -> Result<Response, AppError> {
    x_share_intent_url(params.path.as_deref())
        .map(|url| redirect(&url, Some(NO_STORE_CACHE_CONTROL)))
        .ok_or_else(|| {
            ProblemDetails::bad_request(
                "Invalid or missing ?path (expected an internal /poems/<slug> path)",
            )
            .into()
        })
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/go/x",
            get(|| async { redirect(X_PROFILE_URL, Some(NO_STORE_CACHE_CONTROL)) }),
        )
        .route(
            "/go/telegram",
            get(|| async { redirect(TELEGRAM_URL, Some(NO_STORE_CACHE_CONTROL)) }),
        )
        .route(
            "/go/github",
            get(|| async { redirect(GITHUB_URL, Some(NO_STORE_CACHE_CONTROL)) }),
        )
        .route(
            "/go/raaqim",
            get(|| async { redirect(RAAQIM_URL, Some(NO_STORE_CACHE_CONTROL)) }),
        )
        .route("/go/x-share", get(redirect_to_x_share))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shares_only_same_origin_poem_paths() {
        assert_eq!(
            x_share_intent_url(Some("/poems/TnKK")).unwrap(),
            "https://x.com/intent/tweet?url=https%3A%2F%2Fqafiyah.com%2Fpoems%2FTnKK"
        );
        assert_eq!(
            x_share_intent_url(Some("/poems/A-b_c.d!e~f*g'h(i)j")).unwrap(),
            "https://x.com/intent/tweet?url=https%3A%2F%2Fqafiyah.com%2Fpoems%2FA-b_c.d!e~f*g'h(i)j"
        );
        assert_eq!(
            x_share_intent_url(Some("/poems/%D8%A8 x")).unwrap(),
            "https://x.com/intent/tweet?url=https%3A%2F%2Fqafiyah.com%2Fpoems%2F%25D8%25A8%20x"
        );
        for path in [
            None,
            Some(""),
            Some("/poets/TnKK"),
            Some("/poems/"),
            Some("/poems/a/b"),
            Some("https://evil.test/poems/TnKK"),
            Some("//evil.test/poems/TnKK"),
        ] {
            assert!(x_share_intent_url(path).is_none(), "should refuse {path:?}");
        }
    }
}
