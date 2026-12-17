use axum::body::Body;
use axum::http::{Request, StatusCode};

use crate::features::accounts::api_keys::static_api_keys::StaticApiKeys;
use crate::rate_limit::buckets::McpRequestLimits;
use crate::test_support::{
    FakeSearchIndex, counter_value, gauge_value, histogram_count, request, scrape, send_request,
    state, state_with,
};

const REQUEST_DURATION: &str = "http_server_request_duration_seconds";

#[tokio::test]
async fn a_request_is_counted_once_under_its_route_template() {
    let search_index = FakeSearchIndex::empty();
    let state = state(&search_index);
    let sent = send_request(
        crate::app(state.clone()),
        request("GET", "/v1/search?query=abc&sections=poems"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    let families = scrape(&state.metrics).await;
    assert_eq!(
        histogram_count(
            &families,
            REQUEST_DURATION,
            &[
                ("http_request_method", "GET"),
                ("http_route", "/v1/search"),
                ("http_response_status_code", "200"),
            ]
        ),
        1
    );
}

#[tokio::test]
async fn a_path_parameter_never_becomes_a_label() {
    let search_index = FakeSearchIndex::empty();
    let state = state(&search_index);
    send_request(crate::app(state.clone()), request("GET", "/v1/poems/gnNg")).await;
    let families = scrape(&state.metrics).await;
    assert_eq!(
        histogram_count(
            &families,
            REQUEST_DURATION,
            &[("http_route", "/v1/poems/{slug}")]
        ),
        1
    );
    assert_eq!(
        histogram_count(
            &families,
            REQUEST_DURATION,
            &[("http_route", "/v1/poems/gnNg")]
        ),
        0
    );
}

#[tokio::test]
async fn unmatched_paths_and_unknown_methods_share_one_label_each() {
    let search_index = FakeSearchIndex::empty();
    let state = state(&search_index);
    for path in ["/nope/1", "/nope/2", "/wp-login.php"] {
        let sent = send_request(crate::app(state.clone()), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::NOT_FOUND, "{path}");
    }
    send_request(crate::app(state.clone()), request("FOO", "/healthz")).await;
    let families = scrape(&state.metrics).await;
    assert_eq!(
        histogram_count(
            &families,
            REQUEST_DURATION,
            &[
                ("http_route", "unmatched"),
                ("http_response_status_code", "404")
            ]
        ),
        3
    );
    assert_eq!(
        histogram_count(
            &families,
            REQUEST_DURATION,
            &[("http_request_method", "_OTHER")]
        ),
        1
    );
}

#[tokio::test]
async fn the_public_app_does_not_serve_metrics() {
    let search_index = FakeSearchIndex::empty();
    let sent = send_request(crate::app(state(&search_index)), request("GET", "/metrics")).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_metrics_router_answers_in_the_prometheus_protobuf_format() {
    let search_index = FakeSearchIndex::empty();
    let state = state(&search_index);
    send_request(crate::app(state.clone()), request("GET", "/healthz")).await;
    let sent = send_request(
        crate::observability::metrics::router(state.metrics.clone()),
        request("GET", "/metrics"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.header("content-type"),
        Some(crate::observability::metrics::PROMETHEUS_PROTOBUF_CONTENT_TYPE)
    );
}

const SEARCH_DURATION: &str = "db_client_operation_duration_seconds";

#[tokio::test]
async fn every_search_is_timed_under_its_engine_and_index() {
    let metrics = crate::observability::metrics::Metrics::default();
    metrics.observe_search("poems", 0.01);
    let families = scrape(&metrics).await;
    assert_eq!(
        histogram_count(
            &families,
            SEARCH_DURATION,
            &[
                ("db_system_name", crate::features::search::index::TANTIVY),
                ("db_collection_name", "poems"),
            ]
        ),
        1
    );
}

fn mcp_call(ip: &str) -> Request<Body> {
    Request::builder()
        .uri("/v1/openapi.json")
        .header("cf-connecting-ip", ip)
        .header("x-api-key", "mcp")
        .body(Body::empty())
        .expect("a request")
}

#[tokio::test]
async fn mcp_admissions_and_refusals_are_counted_by_the_limit_that_refused() {
    let search_index = FakeSearchIndex::empty();
    let mut state = state_with(
        &search_index,
        StaticApiKeys::new(Some("internal".into()), Some("full".into()))
            .with_mcp_key(Some("mcp".into())),
        1,
    );
    state.mcp_request_limits = McpRequestLimits {
        hourly_request_limit: 1,
        per_second_request_limit: 100,
        hourly_ip_request_limit: 100,
    };
    let app = crate::app(state.clone());
    assert_eq!(
        send_request(app.clone(), mcp_call("203.0.113.1"))
            .await
            .status,
        StatusCode::OK
    );
    assert_eq!(
        send_request(app, mcp_call("203.0.113.2")).await.status,
        StatusCode::TOO_MANY_REQUESTS
    );
    let families = scrape(&state.metrics).await;
    assert_eq!(
        counter_value(&families, "mcp_rate_limit_admitted_total", &[]),
        1.0
    );
    assert_eq!(
        counter_value(
            &families,
            "mcp_rate_limit_refusals_total",
            &[("limit", "hourly")]
        ),
        1.0
    );
    assert_eq!(
        counter_value(
            &families,
            "mcp_rate_limit_refusals_total",
            &[("limit", "ip")]
        ),
        0.0
    );
}

#[tokio::test]
async fn the_hourly_mcp_request_limit_is_exported() {
    let search_index = FakeSearchIndex::empty();
    let state = state(&search_index);
    state.metrics.set_mcp_hourly_request_limit(20_000);
    let families = scrape(&state.metrics).await;
    assert_eq!(
        gauge_value(&families, "mcp_rate_limit_hourly_limit", &[]),
        20_000.0
    );
}
