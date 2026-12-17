use std::time::Duration;

use axum::extract::MatchedPath;
use axum::http::{Request, Response};
use opentelemetry_sdk::trace::SdkTracerProvider;
use tower_http::classify::{ServerErrorsAsFailures, SharedClassifier};
use tower_http::trace::{MakeSpan, OnResponse, TraceLayer};
use tracing::Span;
use tracing::field::Empty;
use tracing::subscriber::SetGlobalDefaultError;
use tracing_subscriber::fmt::MakeWriter;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::{EnvFilter, Layer};

use crate::config::PRODUCTION_ENVIRONMENT;
use crate::observability::UNMATCHED_ROUTE;
use crate::observability::tracing::{continue_trace, mark_failed};

const SLOW_REQUEST: Duration = Duration::from_secs(2);

const LOGGED_PATH_BYTES: usize = 512;

fn is_unlogged_path(path: &str) -> bool {
    path == "/healthz"
        || path == "/v1/openapi.json"
        || path == "/v1/docs"
        || path.starts_with("/v1/docs/")
}

pub fn default_directives(environment: &str) -> &'static str {
    if environment == PRODUCTION_ENVIRONMENT {
        "warn,qafiyah_api=info"
    } else {
        "warn,qafiyah_api=debug"
    }
}

pub fn subscriber<W>(
    directives: &str,
    writer: W,
    traces: Option<&SdkTracerProvider>,
) -> impl tracing::Subscriber + Send + Sync
where
    W: for<'a> MakeWriter<'a> + Send + Sync + 'static,
{
    let lines = tracing_subscriber::fmt::layer()
        .json()
        .flatten_event(true)
        .with_current_span(true)
        .with_span_list(false)
        .with_target(false)
        .with_writer(writer)
        .with_filter(EnvFilter::new(directives));
    tracing_subscriber::registry()
        .with(lines)
        .with(traces.map(crate::observability::tracing::layer))
}

pub fn init(
    environment: &str,
    traces: Option<&SdkTracerProvider>,
) -> Result<(), SetGlobalDefaultError> {
    let directives = std::env::var("RUST_LOG")
        .ok()
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| default_directives(environment).to_string());
    tracing::subscriber::set_global_default(subscriber(&directives, std::io::stdout, traces))
}

#[derive(Clone, Copy, Debug, Default)]
pub struct RequestSpan;

fn logged_path(path: &str) -> &str {
    path.get(..path.floor_char_boundary(LOGGED_PATH_BYTES))
        .unwrap_or_default()
}

impl<B> MakeSpan<B> for RequestSpan {
    fn make_span(&mut self, request: &Request<B>) -> Span {
        let path = request.uri().path();
        if is_unlogged_path(path) {
            return Span::none();
        }
        let path = logged_path(path);
        let route = request
            .extensions()
            .get::<MatchedPath>()
            .map_or(UNMATCHED_ROUTE, MatchedPath::as_str);
        let request_id = request
            .headers()
            .get("x-request-id")
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default();
        let span = tracing::info_span!(
            "request",
            "otel.name" = format!("{} {route}", request.method()),
            "otel.kind" = "server",
            method = %request.method(),
            route,
            path,
            request_id,
            trace_id = Empty,
            has_api_key = Empty,
            api_key_id = Empty,
            rate_limit_remaining = Empty,
            result_count = Empty,
            poem_slug = Empty,
            poet_slug = Empty,
            kept_slug = Empty,
            era_slug = Empty,
            meter_slug = Empty,
            theme_slug = Empty,
            rhyme_slug = Empty,
            collection_slug = Empty,
            poem_type_slug = Empty,
            feeling_slug = Empty,
            word_ending_slug = Empty,
            locale = Empty,
            query = Empty,
            poem_count = Empty,
            poet_count = Empty,
        );
        continue_trace(&span, request.headers());
        span
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct RequestLine;

impl<B> OnResponse<B> for RequestLine {
    fn on_response(self, response: &Response<B>, latency: Duration, span: &Span) {
        if span.is_none() {
            return;
        }
        let status = response.status().as_u16();
        let duration_milliseconds = u64::try_from(latency.as_millis()).unwrap_or(u64::MAX);
        if response.status().is_server_error() {
            mark_failed(span);
            tracing::error!(status, duration_milliseconds, "request");
        } else if latency > SLOW_REQUEST {
            tracing::warn!(status, duration_milliseconds, "request");
        } else {
            tracing::debug!(status, duration_milliseconds, "request");
        }
    }
}

pub type Trace =
    TraceLayer<SharedClassifier<ServerErrorsAsFailures>, RequestSpan, (), RequestLine, (), (), ()>;

pub fn trace() -> Trace {
    TraceLayer::new_for_http()
        .make_span_with(RequestSpan)
        .on_request(())
        .on_response(RequestLine)
        .on_body_chunk(())
        .on_eos(())
        .on_failure(())
}

pub fn record_result_count(count: u64) {
    Span::current().record("result_count", count);
    if count == 0 {
        tracing::info!("found nothing");
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_long_path_is_cut_to_its_logged_length_on_a_letter_boundary() {
        let long = format!("/{}", "ش".repeat(1000));
        let logged = logged_path(&long);
        assert!(logged.len() <= LOGGED_PATH_BYTES);
        assert!(long.starts_with(logged));
        assert_eq!(logged_path("/v1/poems"), "/v1/poems");
    }

    use super::*;

    #[test]
    fn skips_the_document_the_reference_page_and_the_health_check() {
        assert!(is_unlogged_path("/v1/openapi.json"));
        assert!(is_unlogged_path("/v1/docs"));
        assert!(is_unlogged_path("/v1/docs/anything"));
        assert!(is_unlogged_path("/healthz"));
        assert!(!is_unlogged_path("/v1/poems"));
        assert!(!is_unlogged_path("/v1/search"));
        assert!(!is_unlogged_path("/v1/poems/random"));
        assert!(!is_unlogged_path("/v1/docsXYZ"));
        assert!(!is_unlogged_path("/healthz/x"));
        assert!(!is_unlogged_path("/v1/healthz"));
    }

    #[test]
    fn production_drops_debug_lines_and_keeps_info_and_above() {
        let production = EnvFilter::new(default_directives(PRODUCTION_ENVIRONMENT));
        assert_eq!(
            production.max_level_hint(),
            Some(tracing_subscriber::filter::LevelFilter::INFO)
        );
        for elsewhere in ["development", "unknown", ""] {
            assert_eq!(
                EnvFilter::new(default_directives(elsewhere)).max_level_hint(),
                Some(tracing_subscriber::filter::LevelFilter::DEBUG),
                "{elsewhere}"
            );
        }
    }
}
