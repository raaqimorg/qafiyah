use axum::Router;
use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;

use crate::API_V1_PREFIX;
use crate::http::cache::NO_STORE_CACHE_CONTROL;
use crate::http::response::redirect;
use crate::state::AppState;

pub const PRODUCTION_SITE_URL: &str = "https://qafiyah.com";
pub const PRODUCTION_API_URL: &str = "https://api.qafiyah.com";
pub const SECURITY_EMAIL: &str = "security@qafiyah.com";
pub const SITE_NAME_EN: &str = "Qafiyah";
pub const API_DOCS_PATH: &str = "/docs";
pub const FAVICON_EMOJI: &str = "\u{1F4DC}";
pub const FAVICON_CACHE_CONTROL: &str = "public, max-age=86400";
pub const LLMS_CACHE_CONTROL: &str = "public, max-age=3600";
pub const ROBOTS_CACHE_CONTROL: &str = "public, max-age=86400";
pub const SECURITY_CACHE_CONTROL: &str = "public, max-age=86400";

fn text_response(
    body: String,
    content_type: &'static str,
    cache_control: &'static str,
) -> Response {
    (
        [
            (header::CONTENT_TYPE, HeaderValue::from_static(content_type)),
            (
                header::CACHE_CONTROL,
                HeaderValue::from_static(cache_control),
            ),
        ],
        body,
    )
        .into_response()
}

pub fn redirect_to_docs() -> Response {
    redirect(&format!("{API_V1_PREFIX}{API_DOCS_PATH}"), None)
}

const PLAIN_TEXT: &str = "text/plain; charset=utf-8";

fn get_llms_text() -> Response {
    let api_v1_url = format!("{PRODUCTION_API_URL}{API_V1_PREFIX}");
    let body = LLMS_TEMPLATE
        .replace("{NAME}", SITE_NAME_EN)
        .replace("{API_V1_URL}", &api_v1_url)
        .replace("{SITE}", PRODUCTION_SITE_URL);
    text_response(body, PLAIN_TEXT, LLMS_CACHE_CONTROL)
}

fn get_robots_text() -> Response {
    let body = ROBOTS_TEMPLATE
        .replace("{NAME}", SITE_NAME_EN)
        .replace("{API}", PRODUCTION_API_URL)
        .replace("{SITE}", PRODUCTION_SITE_URL);
    text_response(body, PLAIN_TEXT, ROBOTS_CACHE_CONTROL)
}

fn get_security_text() -> Response {
    let body = SECURITY_TEMPLATE
        .replace("{EMAIL}", SECURITY_EMAIL)
        .replace("{SITE}", PRODUCTION_SITE_URL)
        .replace("{API}", PRODUCTION_API_URL);
    text_response(body, PLAIN_TEXT, SECURITY_CACHE_CONTROL)
}

fn get_health() -> Response {
    text_response("ok".to_string(), PLAIN_TEXT, NO_STORE_CACHE_CONTROL)
}

fn get_favicon() -> Response {
    let body = format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" x="-0.1em" font-size="90">{FAVICON_EMOJI}</text></svg>"#
    );
    text_response(body, "image/svg+xml", FAVICON_CACHE_CONTROL)
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(|| async { redirect_to_docs() }))
        .route("/healthz", get(|| async { get_health() }))
        .route("/llms.txt", get(|| async { get_llms_text() }))
        .route("/robots.txt", get(|| async { get_robots_text() }))
        .route(
            "/.well-known/security.txt",
            get(|| async { get_security_text() }),
        )
        .route("/favicon.ico", get(|| async { get_favicon() }))
}

const LLMS_TEMPLATE: &str = include_str!("../../../../../well-known/llms.api.md");

const ROBOTS_TEMPLATE: &str = include_str!("../../../../../well-known/robots.api.txt");

const SECURITY_TEMPLATE: &str = include_str!("../../../../../well-known/security.txt");
