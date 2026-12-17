use std::sync::Arc;

use axum::http::StatusCode;

use crate::features::site::handlers::{
    FAVICON_CACHE_CONTROL, LLMS_CACHE_CONTROL, ROBOTS_CACHE_CONTROL, SECURITY_CACHE_CONTROL,
};
use crate::test_support::{FakeSearchIndex, app_with, request, send_request};

const TEMPLATE_TOKENS: [&str; 5] = ["{NAME}", "{API_V1_URL}", "{SITE}", "{API}", "{EMAIL}"];

async fn search_index() -> Arc<FakeSearchIndex> {
    FakeSearchIndex::empty()
}

fn fully_rendered(body: &str) -> bool {
    TEMPLATE_TOKENS.iter().all(|token| !body.contains(token))
}

#[tokio::test]
async fn the_llms_index_is_rendered_from_its_template() {
    let search_index = search_index().await;
    let sent = send_request(app_with(&search_index), request("GET", "/llms.txt")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.header("content-type"),
        Some("text/plain; charset=utf-8")
    );
    assert_eq!(sent.header("cache-control"), Some(LLMS_CACHE_CONTROL));
    assert!(sent.body.contains("https://api.qafiyah.com/v1/poems"));
    assert!(sent.body.contains("https://qafiyah.com/developers"));
    assert!(fully_rendered(&sent.body), "{}", sent.body);
}

#[tokio::test]
async fn the_robots_policy_is_rendered_from_its_template() {
    let search_index = search_index().await;
    let sent = send_request(app_with(&search_index), request("GET", "/robots.txt")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.header("content-type"),
        Some("text/plain; charset=utf-8")
    );
    assert_eq!(sent.header("cache-control"), Some(ROBOTS_CACHE_CONTROL));
    assert!(sent.body.contains("User-agent: *"));
    assert!(sent.body.contains("Disallow: /"));
    assert!(sent.body.contains("https://api.qafiyah.com/llms.txt"));
    assert!(fully_rendered(&sent.body), "{}", sent.body);
}

#[tokio::test]
async fn the_security_txt_names_the_security_mailbox() {
    let search_index = search_index().await;
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/.well-known/security.txt"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.header("cache-control"), Some(SECURITY_CACHE_CONTROL));
    assert!(sent.body.contains("mailto:security@qafiyah.com"));
    assert!(
        sent.body
            .contains("Canonical: https://qafiyah.com/.well-known/security.txt")
    );
    assert!(
        sent.body
            .contains("Canonical: https://api.qafiyah.com/.well-known/security.txt")
    );
    assert!(fully_rendered(&sent.body), "{}", sent.body);
}

#[tokio::test]
async fn the_favicon_is_an_inline_svg() {
    let search_index = search_index().await;
    let sent = send_request(app_with(&search_index), request("GET", "/favicon.ico")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.header("content-type"), Some("image/svg+xml"));
    assert_eq!(sent.header("cache-control"), Some(FAVICON_CACHE_CONTROL));
    assert!(sent.body.starts_with("<svg"));
}

#[tokio::test]
async fn the_root_redirects_to_the_reference() {
    let search_index = search_index().await;
    let sent = send_request(app_with(&search_index), request("GET", "/")).await;
    assert_eq!(sent.status, StatusCode::FOUND);
    assert_eq!(sent.header("location"), Some("/v1/docs"));
    assert!(sent.header("cache-control").is_none());
}

#[tokio::test]
async fn the_reference_page_is_html_and_never_cached_by_the_api_layer() {
    let search_index = search_index().await;
    let sent = send_request(app_with(&search_index), request("GET", "/v1/docs")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert!(
        sent.header("content-type")
            .is_some_and(|value| value.starts_with("text/html"))
    );
    assert!(sent.header("etag").is_none());
    assert!(sent.header("cache-control").is_none());
}

#[tokio::test]
async fn the_openapi_document_is_served_as_json() {
    let search_index = search_index().await;
    let sent = send_request(app_with(&search_index), request("GET", "/v1/openapi.json")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.header("content-type"), Some("application/json"));
    assert_eq!(sent.json()["paths"].as_object().expect("paths").len(), 30);
}

#[tokio::test]
async fn the_scalar_script_is_served_as_immutable_javascript() {
    let search_index = search_index().await;
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/v1/docs/scalar-api-reference-1.68.0.js"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.header("content-type"),
        Some("text/javascript; charset=utf-8")
    );
    assert_eq!(
        sent.header("cache-control"),
        Some("public, max-age=31536000, immutable")
    );
    assert!(sent.header("etag").is_none());
    assert!(sent.body.contains("createApiReference"));
}
