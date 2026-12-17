use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::body::{Body, to_bytes};
use axum::extract::{ConnectInfo, State};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderName, HeaderValue, Request, StatusCode};
use axum::response::{IntoResponse, Response};
use prometheus_client::encoding::prometheus_protobuf::prometheus_data_model::MetricFamily;
use prost::Message;
use rmcp::handler::server::tool::Extension;
use rmcp::model::CallToolResult;
use serde_json::Value;
use tokio::sync::Mutex;
use tower::ServiceExt;

use crate::api::ApiClient;
use crate::config::PRODUCTION_SITE_URL;
use crate::observability::metrics::Metrics;
use crate::tools::McpServer;
use crate::tools::results::SiteUrl;

pub(crate) async fn scrape_metrics(metrics: &Metrics) -> Vec<MetricFamily> {
    let response = crate::observability::metrics::router(metrics.clone())
        .oneshot(
            Request::builder()
                .uri("/metrics")
                .body(Body::empty())
                .expect("a request"),
        )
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

pub(crate) fn histogram_count(
    families: &[MetricFamily],
    name: &str,
    labels: &[(&str, &str)],
) -> u64 {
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

#[derive(Clone)]
struct CannedResponse {
    status: StatusCode,
    headers: Vec<(String, String)>,
    body: String,
    delay: Duration,
    recorded: Arc<Mutex<Vec<RecordedRequest>>>,
}

#[derive(Clone, Debug)]
pub(crate) struct RecordedRequest {
    pub(crate) path_and_query: String,
    pub(crate) headers: HeaderMap,
}

pub(crate) struct FakeApi {
    pub(crate) url: String,
    recorded: Arc<Mutex<Vec<RecordedRequest>>>,
}

async fn answer(State(canned): State<CannedResponse>, request: Request<Body>) -> Response {
    canned.recorded.lock().await.push(RecordedRequest {
        path_and_query: request
            .uri()
            .path_and_query()
            .map(ToString::to_string)
            .unwrap_or_default(),
        headers: request.headers().clone(),
    });
    tokio::time::sleep(canned.delay).await;
    let mut response = (canned.status, canned.body).into_response();
    for (name, value) in canned.headers {
        response.headers_mut().insert(
            HeaderName::try_from(name).expect("a header name"),
            HeaderValue::try_from(value).expect("a header value"),
        );
    }
    response
}

impl FakeApi {
    pub(crate) async fn serving(status: StatusCode, headers: &[(&str, &str)], body: &str) -> Self {
        Self::start(status, headers, body, Duration::ZERO).await
    }

    pub(crate) async fn slow(delay: Duration) -> Self {
        Self::start(StatusCode::OK, &[], "{}", delay).await
    }

    async fn start(
        status: StatusCode,
        headers: &[(&str, &str)],
        body: &str,
        delay: Duration,
    ) -> Self {
        let recorded = Arc::new(Mutex::new(Vec::new()));
        let router = Router::new().fallback(answer).with_state(CannedResponse {
            status,
            headers: headers
                .iter()
                .map(|(name, value)| ((*name).to_string(), (*value).to_string()))
                .collect(),
            body: body.to_string(),
            delay,
            recorded: recorded.clone(),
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
            recorded,
        }
    }

    pub(crate) async fn requests(&self) -> Vec<RecordedRequest> {
        self.recorded.lock().await.clone()
    }
}

pub(crate) fn request_parts() -> Extension<Parts> {
    let (mut parts, ()) = Request::builder()
        .header("cf-connecting-ip", "203.0.113.7")
        .body(())
        .expect("a request")
        .into_parts();
    parts
        .extensions
        .insert(ConnectInfo(SocketAddr::from(([172, 27, 0, 5], 40_000))));
    Extension(parts)
}

pub(crate) fn server_with(fake: &FakeApi, metrics: Metrics) -> McpServer {
    McpServer::new(
        ApiClient::new(&fake.url, Some("mcp-key".into()), Duration::from_secs(2))
            .expect("a client"),
        Arc::from(vec!["172.27.0.0/24".parse().expect("a network")]),
        metrics,
        SiteUrl::new(PRODUCTION_SITE_URL),
        1_000,
    )
}

pub(crate) fn server(fake: &FakeApi) -> McpServer {
    server_with(fake, Metrics::default())
}

pub(crate) fn text(result: &CallToolResult) -> String {
    result
        .content
        .first()
        .and_then(|content| content.as_text())
        .map(|content| content.text.clone())
        .unwrap_or_default()
}

pub(crate) fn body(result: &CallToolResult) -> Value {
    assert_ne!(result.is_error, Some(true), "{}", text(result));
    serde_json::from_str(&text(result)).expect("a JSON result")
}

pub(crate) async fn only_request(fake: &FakeApi) -> RecordedRequest {
    let recorded = fake.requests().await;
    assert_eq!(recorded.len(), 1, "one API call");
    let request = recorded.into_iter().next().expect("a request");
    assert_eq!(
        request.headers.get("x-api-key").map(|v| v.as_bytes()),
        Some(&b"mcp-key"[..])
    );
    assert_eq!(
        request
            .headers
            .get("cf-connecting-ip")
            .map(|v| v.as_bytes()),
        Some(&b"203.0.113.7"[..])
    );
    request
}

pub(crate) async fn serving(body: Value) -> FakeApi {
    FakeApi::serving(StatusCode::OK, &[], &body.to_string()).await
}
