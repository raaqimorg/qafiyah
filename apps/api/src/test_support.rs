use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use axum::Router;
use axum::body::{Body, to_bytes};
use axum::http::{HeaderMap, Request, StatusCode};
use opentelemetry_sdk::trace::{InMemorySpanExporter, SdkTracerProvider, SpanData};
use prometheus_client::encoding::prometheus_protobuf::prometheus_data_model::{
    Metric, MetricFamily,
};
use prost::Message;
use serde_json::Value;
use tower::ServiceExt;

use crate::config::{
    DEVELOPMENT_MCP_HOURLY_IP_REQUEST_LIMIT, DEVELOPMENT_MCP_HOURLY_REQUEST_LIMIT,
    DEVELOPMENT_MCP_PER_SECOND_REQUEST_LIMIT,
};
use crate::database::StoreError;
use crate::features::accounts::api_keys::static_api_keys::StaticApiKeys;
use crate::features::poets::types::{
    PoetCursorKey, PoetListParams, PoetRef, PoetSearchResult, PoetSummary,
};
use crate::features::search::service::SearchIndex;
use crate::features::search::types::{
    PoemResultType, PoemSearchParams, PoemSearchResult, PoetResultType, PoetSearchParams,
    SearchResults,
};
use crate::features::taxonomies::types::Term;
use crate::http::pagination::{Page, build_page};
use crate::observability::metrics::Metrics;
use crate::rate_limit::buckets::McpRequestLimits;
use crate::state::AppState;

pub const UNREACHABLE_DATABASE_URL: &str = "postgres://nobody:nothing@127.0.0.1:1/nothing";

pub fn unreachable_database_pool() -> crate::database::PgPool {
    crate::database::pool(
        UNREACHABLE_DATABASE_URL,
        1,
        Duration::from_millis(250),
        String::new(),
        Duration::ZERO,
    )
    .expect("a pool never connects at construction")
}

#[derive(Debug, Clone, PartialEq)]
pub enum Asked {
    Poems(PoemSearchParams),
    Poets(PoetSearchParams),
    PoetList(PoetListParams),
}

#[derive(Clone, Copy)]
enum Answer {
    Nothing,
    OneOfEach,
    Failure,
}

pub struct FakeSearchIndex {
    answer: Answer,
    asked: std::sync::Mutex<Vec<Asked>>,
}

impl FakeSearchIndex {
    fn answering(answer: Answer) -> Arc<Self> {
        Arc::new(Self {
            answer,
            asked: std::sync::Mutex::default(),
        })
    }

    pub fn empty() -> Arc<Self> {
        Self::answering(Answer::Nothing)
    }

    pub fn one_poem_and_one_poet() -> Arc<Self> {
        Self::answering(Answer::OneOfEach)
    }

    pub fn failing() -> Arc<Self> {
        Self::answering(Answer::Failure)
    }

    pub fn asked(&self) -> Vec<Asked> {
        self.asked
            .lock()
            .map(|asked| asked.clone())
            .unwrap_or_default()
    }

    fn record(&self, asked: Asked) -> Result<bool, StoreError> {
        if let Ok(mut seen) = self.asked.lock() {
            seen.push(asked);
        }
        match self.answer {
            Answer::Nothing => Ok(false),
            Answer::OneOfEach => Ok(true),
            Answer::Failure => Err(StoreError::Search("the fake search fails".into())),
        }
    }
}

fn term(name: &str, slug: &str) -> Term {
    Term {
        name: name.into(),
        slug: slug.into(),
    }
}

#[async_trait]
impl SearchIndex for FakeSearchIndex {
    async fn search_poems(
        &self,
        params: &PoemSearchParams,
    ) -> Result<SearchResults<Vec<PoemSearchResult>>, StoreError> {
        let found = self.record(Asked::Poems(params.clone()))?;
        Ok(SearchResults {
            results: found
                .then(|| PoemSearchResult {
                    result_type: PoemResultType::Poem,
                    title: "T".into(),
                    slug: "TnKK".into(),
                    snippet: "a*<mark>b</mark>".into(),
                    poet: PoetRef {
                        name: "P".into(),
                        slug: "yoFB".into(),
                        has_avatar: false,
                        is_anonymous: false,
                    },
                    meter: term("m", "altawil"),
                    era: term("e", "abbasi"),
                    relevance: 2.0,
                })
                .into_iter()
                .collect(),
            total_count: u32::from(found),
        })
    }

    async fn search_poets(
        &self,
        params: &PoetSearchParams,
    ) -> Result<SearchResults<Vec<PoetSearchResult>>, StoreError> {
        let found = self.record(Asked::Poets(params.clone()))?;
        Ok(SearchResults {
            results: found
                .then(|| PoetSearchResult {
                    result_type: PoetResultType::Poet,
                    name: "N".into(),
                    slug: "abcd".into(),
                    era: term("e", "abbasi"),
                    relevance: 2.0,
                })
                .into_iter()
                .collect(),
            total_count: u32::from(found),
        })
    }

    async fn list_poets(
        &self,
        params: &PoetListParams,
    ) -> Result<SearchResults<Page<PoetSummary, PoetCursorKey>>, StoreError> {
        let found = self.record(Asked::PoetList(params.clone()))?;
        let rows: Vec<PoetSummary> = found
            .then(|| PoetSummary {
                name: "N".into(),
                slug: "abcd".into(),
                poem_count: 7,
            })
            .into_iter()
            .collect();
        Ok(SearchResults {
            results: build_page(rows, params.cursor.as_ref(), params.page_size, |poet| {
                PoetCursorKey {
                    score: None,
                    poem_count: poet.poem_count,
                    name_sort: "n".into(),
                    id: 3,
                }
            }),
            total_count: u32::from(found),
        })
    }
}

pub fn state_with(
    search: &Arc<FakeSearchIndex>,
    static_api_keys: StaticApiKeys,
    anonymous_hourly_request_limit: u32,
) -> AppState {
    let metrics = Metrics::default();
    AppState::new(
        unreachable_database_pool(),
        unreachable_database_pool(),
        search.clone(),
        static_api_keys,
        anonymous_hourly_request_limit,
        McpRequestLimits {
            hourly_request_limit: DEVELOPMENT_MCP_HOURLY_REQUEST_LIMIT,
            per_second_request_limit: DEVELOPMENT_MCP_PER_SECOND_REQUEST_LIMIT,
            hourly_ip_request_limit: DEVELOPMENT_MCP_HOURLY_IP_REQUEST_LIMIT,
        },
        metrics,
    )
}

pub fn state(search: &Arc<FakeSearchIndex>) -> AppState {
    state_with(
        search,
        StaticApiKeys::new(Some("internal".into()), Some("full".into()))
            .with_mcp_key(Some("mcp".into())),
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

pub struct TestResponse {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub body: String,
}

impl TestResponse {
    pub fn json(&self) -> Value {
        serde_json::from_str(&self.body).expect("a JSON body")
    }

    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name).and_then(|v| v.to_str().ok())
    }
}

pub async fn send_request(app: Router, request: Request<Body>) -> TestResponse {
    let response = app
        .oneshot(request)
        .await
        .expect("the router is infallible");
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = to_bytes(response.into_body(), 64 * 1024 * 1024)
        .await
        .expect("a readable body");
    TestResponse {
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
    let response = crate::observability::metrics::router(metrics.clone())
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

fn labeled<'a>(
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
    labeled(families, name, labels)
        .filter_map(|metric| metric.counter.as_ref())
        .map(|counter| counter.value)
        .sum()
}

pub fn gauge_value(families: &[MetricFamily], name: &str, labels: &[(&str, &str)]) -> f64 {
    labeled(families, name, labels)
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

pub async fn logged(app: Router, request: Request<Body>) -> (TestResponse, Vec<Value>) {
    static INSTALLED: std::sync::OnceLock<()> = std::sync::OnceLock::new();
    INSTALLED.get_or_init(|| {
        tracing::subscriber::set_global_default(crate::observability::logging::subscriber(
            crate::observability::logging::default_directives("development"),
            ThreadLogs,
            Some(&traces().0),
        ))
        .expect("one global subscriber for the test binary");
    });
    let buffer = Arc::new(std::sync::Mutex::new(Vec::new()));
    CAPTURE.with(|capture| *capture.borrow_mut() = Some(buffer.clone()));
    let sent = send_request(app, request).await;
    CAPTURE.with(|capture| *capture.borrow_mut() = None);
    let bytes = buffer.lock().expect("the log buffer").clone();
    let lines = String::from_utf8_lossy(&bytes)
        .lines()
        .map(|line| serde_json::from_str(line).expect("every log line is JSON"))
        .collect();
    (sent, lines)
}

pub(crate) fn app_with(search: &Arc<FakeSearchIndex>) -> Router {
    crate::app(state(search))
}
