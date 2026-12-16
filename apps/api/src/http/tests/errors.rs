use axum::http::StatusCode;

use crate::test_support::{FakeSearchIndex, app_with, request, send_request};

#[tokio::test]
async fn a_database_that_cannot_be_reached_is_answered_with_temporary_problem_details_that_hide_its_cause()
 {
    let search_index = FakeSearchIndex::empty();
    let sent = send_request(app_with(&search_index), request("GET", "/v1/poems/count")).await;
    assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(sent.header("retry-after"), Some("2"));
    assert_eq!(
        sent.header("content-type"),
        Some("application/problem+json")
    );
    assert_eq!(sent.header("cache-control"), Some("no-store"));
    assert!(sent.header("etag").is_none());
    let body = sent.json();
    assert_eq!(body["code"], "SERVICE_UNAVAILABLE");
    assert_eq!(body["detail"], "Temporarily unavailable, try again shortly");
    assert_eq!(body["instance"], "/v1/poems/count");
    assert!(
        !sent.body.contains("127.0.0.1"),
        "the cause must not leak: {}",
        sent.body
    );
}

#[tokio::test]
async fn a_search_failure_is_answered_with_generic_problem_details_that_hide_its_cause() {
    let search_index = FakeSearchIndex::failing();
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/v1/search?query=%D8%AD%D8%A8"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::INTERNAL_SERVER_ERROR);
    let body = sent.json();
    assert_eq!(body["code"], "INTERNAL_SERVER_ERROR");
    assert!(!sent.body.contains("boom"));
}

#[tokio::test]
async fn malformed_input_is_refused_by_name_before_any_backend_is_asked() {
    let search_index = FakeSearchIndex::empty();
    let four = "must be four letters, a to z or A to Z";
    let term = "must be a lowercase slug of letters and hyphens, at most 64 characters";
    let filters = "expected one of `poet`, `meter`, `rhyme`, `theme`, `locale`";
    for (path, detail) in [
        (
            "/v1/poems/abc",
            format!("Invalid path parameter `slug`: {four}"),
        ),
        (
            "/v1/poems/ab1d",
            format!("Invalid path parameter `slug`: {four}"),
        ),
        (
            "/v1/meters/ALTAWIL",
            format!("Invalid path parameter `slug`: {term}"),
        ),
        (
            "/v1/eras/-x",
            format!("Invalid path parameter `slug`: {term}"),
        ),
        (
            "/v1/poem-types/HURR",
            format!("Invalid path parameter `slug`: {term}"),
        ),
        (
            "/v1/poets/%D8%AD%D8%A8%D9%8A%D8%A8",
            format!("Invalid path parameter `slug`: {four}"),
        ),
        (
            "/v1/poems/facets",
            "Invalid query string: missing field `poet`".to_string(),
        ),
        (
            "/v1/poems/facets?poet=abc",
            format!("Invalid query parameter `poet`: {four}"),
        ),
        (
            "/v1/poems/facets?poet=yoFB&poet=abCD",
            "Invalid query parameter `poet`: unsupported value".to_string(),
        ),
        (
            "/v1/poems/facets?poet=yoFB&meter=ALTAWIL",
            format!("Invalid query parameter `meter[0]`: {term}"),
        ),
        (
            "/v1/poems/facets?poet[]=yoFB",
            format!("Invalid query parameter `poet[]`: unknown field `poet[]`, {filters}"),
        ),
        (
            "/v1/poems/facets?poet=yoFB&rhyme[x]=meem",
            format!("Invalid query parameter `rhyme[x]`: unknown field `rhyme[x]`, {filters}"),
        ),
    ] {
        let sent = send_request(app_with(&search_index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
        let body = sent.json();
        assert_eq!(body["code"], "BAD_REQUEST", "{path}");
        assert_eq!(body["title"], "Bad request", "{path}");
        assert_eq!(body["detail"], detail, "{path}");
        assert_eq!(
            body["type"], "https://qafiyah.com/errors/bad-request",
            "{path}"
        );
    }
    assert!(search_index.asked().is_empty());
}

#[tokio::test]
async fn all_problem_details_have_the_six_members_in_contract_order() {
    let search_index = FakeSearchIndex::empty();
    let sent = send_request(app_with(&search_index), request("GET", "/v1/poems/abc")).await;
    let positions: Vec<usize> = [
        "\"type\"",
        "\"title\"",
        "\"status\"",
        "\"code\"",
        "\"instance\"",
        "\"detail\"",
    ]
    .iter()
    .map(|member| {
        sent.body
            .find(member)
            .unwrap_or_else(|| panic!("{member} in {}", sent.body))
    })
    .collect();
    assert!(
        positions.windows(2).all(|pair| pair[0] < pair[1]),
        "{}",
        sent.body
    );
    assert_eq!(sent.json().as_object().expect("an object").len(), 6);
}
