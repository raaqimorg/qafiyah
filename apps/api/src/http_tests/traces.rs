use axum::http::StatusCode;
use opentelemetry::trace::{SpanId, Status};

use crate::http_tests::{app_with, empty_hits};
use crate::test_support::{FakeEs, exported_spans, logged, request};

const PARENT_SPAN: &str = "00f067aa0ba902b7";

fn traceparent(trace_id: &str) -> String {
    format!("00-{trace_id}-{PARENT_SPAN}-01")
}

fn with_traceparent(
    method: &str,
    uri: &str,
    trace_id: &str,
) -> axum::http::Request<axum::body::Body> {
    let mut incoming = request(method, uri);
    incoming.headers_mut().insert(
        "traceparent",
        traceparent(trace_id).parse().expect("a header value"),
    );
    incoming
}

#[tokio::test]
async fn a_request_continues_the_callers_trace_and_logs_its_id() {
    let trace_id = "4bf92f3577b34da6a3ce929d0e0e4736";
    let es = FakeEs::serving(StatusCode::OK, empty_hits()).await;
    let (sent, lines) = logged(
        app_with(&es),
        with_traceparent("GET", "/robots.txt", trace_id),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(lines[0]["span"]["trace_id"], trace_id);
    let spans = exported_spans(trace_id);
    let server = spans
        .iter()
        .find(|span| span.name == "GET /robots.txt")
        .expect("the request span");
    assert_eq!(server.parent_span_id.to_string(), PARENT_SPAN);
}

#[tokio::test]
async fn a_request_without_a_caller_trace_starts_its_own() {
    let es = FakeEs::serving(StatusCode::OK, empty_hits()).await;
    let (_, lines) = logged(app_with(&es), request("GET", "/robots.txt")).await;
    let trace_id = lines[0]["span"]["trace_id"]
        .as_str()
        .expect("a trace id")
        .to_string();
    assert_eq!(trace_id.len(), 32, "{trace_id}");
    let spans = exported_spans(&trace_id);
    assert_eq!(spans.len(), 1, "{spans:?}");
    assert_eq!(spans[0].parent_span_id, SpanId::INVALID);
}

#[tokio::test]
async fn a_search_exports_its_elasticsearch_call_as_a_child_span() {
    let trace_id = "0af7651916cd43dd8448eb211c80319c";
    let es = FakeEs::serving(StatusCode::OK, empty_hits()).await;
    let (sent, _) = logged(
        app_with(&es),
        with_traceparent("GET", "/v1/search?q=abc&types=poems", trace_id),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    let spans = exported_spans(trace_id);
    let server = spans
        .iter()
        .find(|span| span.name == "GET /v1/search")
        .expect("the request span");
    let search = spans
        .iter()
        .find(|span| span.name == "search")
        .expect("the Elasticsearch span");
    assert_eq!(search.parent_span_id, server.span_context.span_id());
}

#[tokio::test]
async fn a_server_error_marks_its_span_failed() {
    let trace_id = "5b8efff798038103d269b633813fc60c";
    let es = FakeEs::serving(StatusCode::OK, empty_hits()).await;
    let (sent, _) = logged(
        app_with(&es),
        with_traceparent("GET", "/v1/poems/gnNg", trace_id),
    )
    .await;
    assert!(sent.status.is_server_error(), "{}", sent.status);
    let spans = exported_spans(trace_id);
    let server = spans
        .iter()
        .find(|span| span.name == "GET /v1/poems/{slug}")
        .expect("the request span");
    assert!(
        matches!(server.status, Status::Error { .. }),
        "{:?}",
        server.status
    );
}
