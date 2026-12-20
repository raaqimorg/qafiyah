use opentelemetry::trace::{Status, TracerProvider as _};
use opentelemetry_http::HeaderInjector;
use opentelemetry_otlp::SpanExporter;
use opentelemetry_sdk::Resource;
use opentelemetry_sdk::propagation::TraceContextPropagator;
use opentelemetry_sdk::trace::SdkTracerProvider;
use reqwest::header::HeaderMap;
use tracing::{Level, Span, Subscriber};
use tracing_opentelemetry::OpenTelemetrySpanExt;
use tracing_subscriber::Layer;
use tracing_subscriber::filter::Targets;
use tracing_subscriber::registry::LookupSpan;

pub const TARGET: &str = "otel";
const SERVICE: &str = "mcp";
const ENDPOINT: &str = "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT";

pub fn from_env() -> Result<Option<SdkTracerProvider>, String> {
    if std::env::var(ENDPOINT)
        .ok()
        .is_none_or(|value| value.is_empty())
    {
        return Ok(None);
    }
    let exporter = SpanExporter::builder()
        .with_http()
        .build()
        .map_err(|error| error.to_string())?;
    Ok(Some(
        SdkTracerProvider::builder()
            .with_batch_exporter(exporter)
            .with_resource(Resource::builder().with_service_name(SERVICE).build())
            .build(),
    ))
}

pub fn layer<S>(provider: &SdkTracerProvider) -> impl Layer<S> + use<S>
where
    S: Subscriber + for<'a> LookupSpan<'a>,
{
    opentelemetry::global::set_text_map_propagator(TraceContextPropagator::new());
    tracing_opentelemetry::layer()
        .with_tracer(provider.tracer("qafiyah-mcp"))
        .with_filter(Targets::new().with_target(TARGET, Level::INFO))
}

pub fn build_trace_headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    let context = Span::current().context();
    opentelemetry::global::get_text_map_propagator(|propagator| {
        propagator.inject_context(&context, &mut HeaderInjector(&mut headers));
    });
    headers
}

pub fn mark_failed(span: &Span) {
    span.set_status(Status::error(""));
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use axum::http::StatusCode;
    use opentelemetry::trace::TraceContextExt;
    use tracing::Instrument;
    use tracing_subscriber::layer::SubscriberExt;

    use super::*;
    use crate::api::ApiClient;
    use crate::test_support::FakeApi;

    fn install() {
        static INSTALLED: std::sync::OnceLock<()> = std::sync::OnceLock::new();
        INSTALLED.get_or_init(|| {
            let provider = SdkTracerProvider::builder()
                .with_simple_exporter(opentelemetry_sdk::trace::InMemorySpanExporter::default())
                .build();
            tracing::subscriber::set_global_default(
                tracing_subscriber::registry().with(layer(&provider)),
            )
            .expect("one global subscriber for the test binary");
        });
    }

    #[tokio::test]
    async fn a_call_inside_a_tool_span_carries_its_trace_to_the_api() {
        install();
        let fake = FakeApi::serving(StatusCode::OK, &[], "{}").await;
        let api_client =
            ApiClient::new(&fake.url, None, Duration::from_secs(2)).expect("an API client");
        let span = tracing::info_span!(target: TARGET, "tool");
        let trace_id = span.context().span().span_context().trace_id().to_string();
        api_client
            .get(&["poems", "Abcd"], &[], None, None)
            .instrument(span)
            .await
            .expect("a reply");
        let recorded = fake.requests().await;
        let traceparent = recorded[0]
            .headers
            .get("traceparent")
            .and_then(|value| value.to_str().ok())
            .expect("a traceparent header");
        assert!(
            traceparent.starts_with(&format!("00-{trace_id}-")),
            "{traceparent}"
        );
    }
}
