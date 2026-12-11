use std::sync::Arc;
use std::time::Duration;

use axum::body::{Body, to_bytes};
use axum::extract::{Path, State};
use axum::http::{HeaderMap, Request, StatusCode};
use axum::routing::post;
use axum::{Json, Router};
use opentelemetry_sdk::trace::{InMemorySpanExporter, SdkTracerProvider, SpanData};
use prometheus_client::encoding::prometheus_protobuf::prometheus_data_model::{
    Metric, MetricFamily,
};
use prost::Message;
use serde_json::Value;
use tokio::sync::Mutex;
use tower::ServiceExt;

use crate::auth::Keys;
use crate::constants::{DEV_MCP_ADDRESS_REQUESTS, DEV_MCP_BURST, DEV_MCP_REQUESTS};
use crate::es::client::Es;
use crate::metrics::Metrics;
use crate::rate_limit::McpLimits;
use crate::state::AppState;

const UNREACHABLE_POSTGRES: &str = "postgres://nobody:nothing@127.0.0.1:1/nothing";

pub fn lazy_pool() -> crate::db::PgPool {
    crate::db::pool(
        UNREACHABLE_POSTGRES,
        1,
        Duration::from_millis(250),
        String::new(),
        Duration::ZERO,
    )
    .expect("a pool never connects at construction")
}

#[derive(Clone)]
struct Canned {
    status: StatusCode,
    body: Value,
    seen: Arc<Mutex<Vec<(String, Value)>>>,
}

pub struct FakeEs {
    pub url: String,
    seen: Arc<Mutex<Vec<(String, Value)>>>,
}

async fn answer(
    State(canned): State<Canned>,
    Path(index): Path<String>,
    Json(body): Json<Value>,
) -> (StatusCode, Json<Value>) {
    canned.seen.lock().await.push((index, body));
    (canned.status, Json(canned.body.clone()))
}

impl FakeEs {
    pub async fn serving(status: StatusCode, body: Value) -> Self {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let router = Router::new()
            .route("/{index}/_search", post(answer))
            .with_state(Canned {
                status,
                body,
                seen: seen.clone(),
            });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("an ephemeral port");
        let address = listener.local_addr().expect("a bound address");
        tokio::spawn(async move {
            let _result = axum::serve(listener, router).await;
        });
        Self {
            url: format!("http://{address}"),
            seen,
        }
    }

    pub async fn requests(&self) -> Vec<(String, Value)> {
        self.seen.lock().await.clone()
    }
}

pub fn state_with(es: &FakeEs, keys: Keys, anon_requests: u32) -> AppState {
    let metrics = Metrics::default();
    AppState::new(
        lazy_pool(),
        lazy_pool(),
        Es::with_timeout(&es.url, Duration::from_secs(2), metrics.clone())
            .expect("a fake endpoint"),
        keys,
        anon_requests,
        McpLimits {
            requests: DEV_MCP_REQUESTS,
            burst: DEV_MCP_BURST,
            address_requests: DEV_MCP_ADDRESS_REQUESTS,
        },
        metrics,
    )
}

pub fn state(es: &FakeEs) -> AppState {
    state_with(
        es,
        Keys::new(Some("internal".into()), Some("full".into())).with_mcp(Some("mcp".into())),
        1_000_000,
    )
}

pub fn request(method: &str, path: &str) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(path)
        .body(Body::empty())
        .expect("a well-formed test request")
}

pub struct Sent {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub body: String,
}

impl Sent {
    pub fn json(&self) -> Value {
        serde_json::from_str(&self.body).expect("a JSON body")
    }

    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name).and_then(|v| v.to_str().ok())
    }
}

pub async fn send(app: Router, request: Request<Body>) -> Sent {
    let response = app
        .oneshot(request)
        .await
        .expect("the router is infallible");
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = to_bytes(response.into_body(), 64 * 1024 * 1024)
        .await
        .expect("a readable body");
    Sent {
        status,
        headers,
        body: String::from_utf8_lossy(&bytes).into_owned(),
    }
}

pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Self(seed.max(1))
    }

    pub fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }

    pub fn below(&mut self, n: u64) -> u64 {
        self.next_u64().rem_euclid(n.max(1))
    }

    pub fn bytes(&mut self, len: usize) -> Vec<u8> {
        (0..len).map(|_| self.next_u64().to_le_bytes()[0]).collect()
    }

    pub fn pick<'a>(&mut self, items: &'a [&'a str]) -> &'a str {
        let index = usize::try_from(self.below(u64::try_from(items.len()).expect("fits u64")))
            .expect("fits usize");
        items[index]
    }
}

pub async fn scrape(metrics: &Metrics) -> Vec<MetricFamily> {
    let response = crate::metrics::router(metrics.clone())
        .oneshot(request("GET", "/metrics"))
        .await
        .expect("the metrics router is infallible");
    let mut bytes = to_bytes(response.into_body(), 16 * 1024 * 1024)
        .await
        .expect("a readable body");
    let mut families = Vec::new();
    while !bytes.is_empty() {
        families.push(
            MetricFamily::decode_length_delimited(&mut bytes).expect("a delimited metric family"),
        );
    }
    families
}

fn labelled<'a>(
    families: &'a [MetricFamily],
    name: &'a str,
    labels: &'a [(&'a str, &'a str)],
) -> impl Iterator<Item = &'a Metric> {
    families
        .iter()
        .filter(move |family| family.name == name)
        .flat_map(|family| &family.metric)
        .filter(move |metric| {
            labels.iter().all(|(key, value)| {
                metric
                    .label
                    .iter()
                    .any(|pair| pair.name == *key && pair.value == *value)
            })
        })
}

pub fn counter_value(families: &[MetricFamily], name: &str, labels: &[(&str, &str)]) -> f64 {
    labelled(families, name, labels)
        .filter_map(|metric| metric.counter.as_ref())
        .map(|counter| counter.value)
        .sum()
}

pub fn gauge_value(families: &[MetricFamily], name: &str, labels: &[(&str, &str)]) -> f64 {
    labelled(families, name, labels)
        .filter_map(|metric| metric.gauge.as_ref())
        .map(|gauge| gauge.value)
        .sum()
}

pub fn histogram_count(families: &[MetricFamily], name: &str, labels: &[(&str, &str)]) -> u64 {
    families
        .iter()
        .filter(|family| family.name == name)
        .flat_map(|family| &family.metric)
        .filter(|metric| {
            labels.iter().all(|(key, value)| {
                metric
                    .label
                    .iter()
                    .any(|pair| pair.name == *key && pair.value == *value)
            })
        })
        .filter_map(|metric| metric.histogram.as_ref())
        .map(|histogram| histogram.sample_count)
        .sum()
}

thread_local! {
    static CAPTURE: std::cell::RefCell<Option<Arc<std::sync::Mutex<Vec<u8>>>>> =
        const { std::cell::RefCell::new(None) };
}

#[derive(Clone, Copy, Default)]
struct ThreadLogs;

impl std::io::Write for ThreadLogs {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        CAPTURE.with(|capture| {
            if let Some(buffer) = capture.borrow().as_ref()
                && let Ok(mut buffer) = buffer.lock()
            {
                buffer.extend_from_slice(bytes);
            }
        });
        Ok(bytes.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl<'a> tracing_subscriber::fmt::MakeWriter<'a> for ThreadLogs {
    type Writer = Self;

    fn make_writer(&'a self) -> Self::Writer {
        *self
    }
}

fn traces() -> &'static (SdkTracerProvider, InMemorySpanExporter) {
    static TRACES: std::sync::OnceLock<(SdkTracerProvider, InMemorySpanExporter)> =
        std::sync::OnceLock::new();
    TRACES.get_or_init(|| {
        let exporter = InMemorySpanExporter::default();
        let provider = SdkTracerProvider::builder()
            .with_simple_exporter(exporter.clone())
            .build();
        (provider, exporter)
    })
}

pub fn exported_spans(trace_id: &str) -> Vec<SpanData> {
    traces()
        .1
        .get_finished_spans()
        .expect("the exported spans")
        .into_iter()
        .filter(|span| span.span_context.trace_id().to_string() == trace_id)
        .collect()
}

pub async fn logged(app: Router, request: Request<Body>) -> (Sent, Vec<Value>) {
    static INSTALLED: std::sync::OnceLock<()> = std::sync::OnceLock::new();
    INSTALLED.get_or_init(|| {
        tracing::subscriber::set_global_default(crate::log::subscriber(
            crate::log::default_directives("development"),
            ThreadLogs,
            Some(&traces().0),
        ))
        .expect("one global subscriber for the test binary");
    });
    let buffer = Arc::new(std::sync::Mutex::new(Vec::new()));
    CAPTURE.with(|capture| *capture.borrow_mut() = Some(buffer.clone()));
    let sent = send(app, request).await;
    CAPTURE.with(|capture| *capture.borrow_mut() = None);
    let bytes = buffer.lock().expect("the log buffer").clone();
    let lines = String::from_utf8_lossy(&bytes)
        .lines()
        .map(|line| serde_json::from_str(line).expect("every log line is JSON"))
        .collect();
    (sent, lines)
}
