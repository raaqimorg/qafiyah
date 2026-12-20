use std::net::IpAddr;
use std::time::Duration;

use reqwest::StatusCode;
use reqwest::header::{CONTENT_LANGUAGE, LOCATION, RETRY_AFTER};
use url::Url;

use crate::client_ip::CLOUDFLARE_CONNECTING_IP_HEADER;

const REQUEST_ID_HEADER: &str = "x-request-id";

pub const API_V1_PREFIX: &str = "/v1";
pub const API_KEY_HEADER: &str = "x-api-key";
pub const API_CALL_TIMEOUT_SECONDS: u64 = 8;

#[derive(Clone)]
pub struct ApiClient {
    http_client: reqwest::Client,
    base_url: Url,
    static_api_key: Option<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum ApiReply {
    Body {
        text: String,
        language: Option<String>,
    },
    FormerSlug(String),
}

#[derive(Debug, PartialEq, Eq)]
pub enum ApiFailure {
    RateLimited { retry_after: Option<u64> },
    BadRequest(Option<String>),
    NotFound,
    Unavailable,
    BadResponse,
}

impl ApiClient {
    pub fn new(
        base_url: &str,
        static_api_key: Option<String>,
        timeout: Duration,
    ) -> Result<Self, String> {
        let base_url =
            Url::parse(base_url).map_err(|e| format!("INTERNAL_API_URL is not a URL: {e}"))?;
        if base_url.cannot_be_a_base() {
            return Err("INTERNAL_API_URL cannot be a base URL".into());
        }
        let http_client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(timeout)
            .build()
            .map_err(|e| format!("the API client could not be built: {e}"))?;
        Ok(Self {
            http_client,
            base_url,
            static_api_key,
        })
    }

    fn url(
        &self,
        path_segments: &[&str],
        query_params: &[(&str, String)],
    ) -> Result<Url, ApiFailure> {
        let mut url = self.base_url.clone();
        url.path_segments_mut()
            .map_err(|()| ApiFailure::Unavailable)?
            .pop_if_empty()
            .push(API_V1_PREFIX.trim_start_matches('/'))
            .extend(path_segments);
        if !query_params.is_empty() {
            url.query_pairs_mut().extend_pairs(
                query_params
                    .iter()
                    .map(|(name, value)| (*name, value.as_str())),
            );
        }
        Ok(url)
    }

    pub async fn get(
        &self,
        path_segments: &[&str],
        query_params: &[(&str, String)],
        client_ip: Option<IpAddr>,
        request_id: Option<&str>,
    ) -> Result<ApiReply, ApiFailure> {
        let mut request = self
            .http_client
            .get(self.url(path_segments, query_params)?)
            .headers(crate::observability::tracing::build_trace_headers());
        if let Some(static_api_key) = &self.static_api_key {
            request = request.header(API_KEY_HEADER, static_api_key);
        }
        if let Some(client_ip) = client_ip {
            request = request.header(CLOUDFLARE_CONNECTING_IP_HEADER, client_ip.to_string());
        }
        if let Some(request_id) = request_id {
            request = request.header(REQUEST_ID_HEADER, request_id);
        }
        let response = request.send().await.map_err(|error| {
            if error.is_builder() {
                ApiFailure::BadRequest(None)
            } else {
                ApiFailure::Unavailable
            }
        })?;
        match response.status() {
            StatusCode::OK => {
                let language = response
                    .headers()
                    .get(CONTENT_LANGUAGE)
                    .and_then(|value| value.to_str().ok())
                    .map(str::to_string);
                response
                    .text()
                    .await
                    .map(|text| ApiReply::Body { text, language })
                    .map_err(|_| ApiFailure::Unavailable)
            }
            StatusCode::MOVED_PERMANENTLY => response
                .headers()
                .get(LOCATION)
                .and_then(|location| location.to_str().ok())
                .map(|location| ApiReply::FormerSlug(location.to_string()))
                .ok_or(ApiFailure::BadResponse),
            StatusCode::BAD_REQUEST => {
                let detail = response
                    .json::<serde_json::Value>()
                    .await
                    .ok()
                    .and_then(|problem| problem.get("detail")?.as_str().map(str::to_string));
                Err(ApiFailure::BadRequest(detail))
            }
            StatusCode::NOT_FOUND => Err(ApiFailure::NotFound),
            StatusCode::TOO_MANY_REQUESTS => Err(ApiFailure::RateLimited {
                retry_after: response
                    .headers()
                    .get(RETRY_AFTER)
                    .and_then(|value| value.to_str().ok())
                    .and_then(|value| value.trim().parse().ok()),
            }),
            status if status.is_server_error() => Err(ApiFailure::Unavailable),
            _ => Err(ApiFailure::BadResponse),
        }
    }
}

#[cfg(test)]
mod tests {
    use std::net::IpAddr;
    use std::time::Duration;

    use axum::http::StatusCode;

    use super::*;
    use crate::test_support::FakeApi;

    type Case = (
        StatusCode,
        &'static [(&'static str, &'static str)],
        &'static str,
        ApiFailure,
    );

    fn api_client(url: &str, timeout: Duration) -> ApiClient {
        ApiClient::new(url, Some("mcp-key".into()), timeout).expect("an API client")
    }

    fn client_ip() -> Option<IpAddr> {
        Some("203.0.113.7".parse().expect("an address"))
    }

    fn query_of(path_and_query: &str) -> Vec<(String, String)> {
        let query = path_and_query.split_once('?').map_or("", |(_, q)| q);
        url::form_urlencoded::parse(query.as_bytes())
            .map(|(key, value)| (key.into_owned(), value.into_owned()))
            .collect()
    }

    #[tokio::test]
    async fn a_call_sends_the_key_the_client_ip_and_the_request_id_and_nothing_else() {
        let fake = FakeApi::serving(StatusCode::OK, &[], "{}").await;
        let reply = api_client(&fake.url, Duration::from_secs(2))
            .get(&["poems", "Abcd"], &[], client_ip(), Some("request-1"))
            .await;
        assert_eq!(
            reply,
            Ok(ApiReply::Body {
                text: "{}".into(),
                language: None
            })
        );
        let recorded = fake.requests().await;
        assert_eq!(recorded.len(), 1);
        assert_eq!(recorded[0].path_and_query, "/v1/poems/Abcd");
        assert_eq!(
            recorded[0].headers.get("x-api-key").map(|v| v.as_bytes()),
            Some(&b"mcp-key"[..])
        );
        assert_eq!(
            recorded[0]
                .headers
                .get("cf-connecting-ip")
                .map(|v| v.as_bytes()),
            Some(&b"203.0.113.7"[..])
        );
        assert_eq!(
            recorded[0]
                .headers
                .get("x-request-id")
                .map(|v| v.as_bytes()),
            Some(&b"request-1"[..])
        );
        assert!(recorded[0].headers.get("x-forwarded-for").is_none());
    }

    #[tokio::test]
    async fn a_call_without_a_client_ip_sends_no_ip_header() {
        let fake = FakeApi::serving(StatusCode::OK, &[], "{}").await;
        let _reply = api_client(&fake.url, Duration::from_secs(2))
            .get(&["feelings"], &[], None, None)
            .await;
        let recorded = fake.requests().await;
        assert!(recorded[0].headers.get("cf-connecting-ip").is_none());
    }

    #[tokio::test]
    async fn a_segment_cannot_change_the_route() {
        let fake = FakeApi::serving(StatusCode::OK, &[], "{}").await;
        let _reply = api_client(&fake.url, Duration::from_secs(2))
            .get(&["poems", "a/b"], &[], None, None)
            .await;
        assert_eq!(fake.requests().await[0].path_and_query, "/v1/poems/a%2Fb");
    }

    #[tokio::test]
    async fn arabic_query_reaches_the_api_unchanged() {
        let fake = FakeApi::serving(StatusCode::OK, &[], "{}").await;
        let text = "قِفا نَبكِ";
        let _reply = api_client(&fake.url, Duration::from_secs(2))
            .get(&["search"], &[("query", text.into())], None, None)
            .await;
        let recorded = fake.requests().await;
        assert_eq!(
            query_of(&recorded[0].path_and_query),
            vec![("query".to_string(), text.to_string())]
        );
    }

    #[tokio::test]
    async fn repeated_parameters_stay_repeated() {
        let fake = FakeApi::serving(StatusCode::OK, &[], "{}").await;
        let _reply = api_client(&fake.url, Duration::from_secs(2))
            .get(
                &["poems"],
                &[("era", "jahili".into()), ("era", "abbasi".into())],
                None,
                None,
            )
            .await;
        assert_eq!(
            fake.requests().await[0].path_and_query,
            "/v1/poems?era=jahili&era=abbasi"
        );
    }

    #[tokio::test]
    async fn a_url_too_long_to_send_is_a_bad_request_and_is_never_sent() {
        let fake = FakeApi::serving(StatusCode::OK, &[], "{}").await;
        let reply = api_client(&fake.url, Duration::from_secs(2))
            .get(&["search"], &[("query", "ب".repeat(12_000))], None, None)
            .await;
        assert_eq!(reply, Err(ApiFailure::BadRequest(None)));
        assert!(fake.requests().await.is_empty());
    }

    #[tokio::test]
    async fn a_301_is_returned_as_a_former_slug_and_not_followed() {
        let fake = FakeApi::serving(
            StatusCode::MOVED_PERMANENTLY,
            &[("location", "/v1/poems/Wxyz")],
            "",
        )
        .await;
        let reply = api_client(&fake.url, Duration::from_secs(2))
            .get(&["poems", "Abcd"], &[], None, None)
            .await;
        assert_eq!(reply, Ok(ApiReply::FormerSlug("/v1/poems/Wxyz".into())));
        assert_eq!(fake.requests().await.len(), 1);
    }

    #[tokio::test]
    async fn each_status_maps_to_its_failure() {
        let cases: [Case; 8] = [
            (
                StatusCode::TOO_MANY_REQUESTS,
                &[("retry-after", "30")],
                "",
                ApiFailure::RateLimited {
                    retry_after: Some(30),
                },
            ),
            (
                StatusCode::TOO_MANY_REQUESTS,
                &[],
                "",
                ApiFailure::RateLimited { retry_after: None },
            ),
            (
                StatusCode::BAD_REQUEST,
                &[],
                r#"{"detail":"must be the `nextCursor` or `previousCursor` value of a page of this list"}"#,
                ApiFailure::BadRequest(Some(
                    "must be the `nextCursor` or `previousCursor` value of a page of this list"
                        .into(),
                )),
            ),
            (
                StatusCode::BAD_REQUEST,
                &[],
                "not json",
                ApiFailure::BadRequest(None),
            ),
            (StatusCode::NOT_FOUND, &[], "", ApiFailure::NotFound),
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                &[],
                "",
                ApiFailure::Unavailable,
            ),
            (
                StatusCode::SERVICE_UNAVAILABLE,
                &[],
                "",
                ApiFailure::Unavailable,
            ),
            (
                StatusCode::MOVED_PERMANENTLY,
                &[],
                "",
                ApiFailure::BadResponse,
            ),
        ];
        for (status, headers, body, failure) in cases {
            let fake = FakeApi::serving(status, headers, body).await;
            let reply = api_client(&fake.url, Duration::from_secs(2))
                .get(&["poems"], &[], None, None)
                .await;
            assert_eq!(reply, Err(failure), "{status} {headers:?}");
        }
        let teapot = FakeApi::serving(StatusCode::IM_A_TEAPOT, &[], "").await;
        assert_eq!(
            api_client(&teapot.url, Duration::from_secs(2))
                .get(&["poems"], &[], None, None)
                .await,
            Err(ApiFailure::BadResponse)
        );
    }

    #[tokio::test]
    async fn a_slow_or_absent_api_is_unavailable() {
        let slow = FakeApi::slow(Duration::from_millis(500)).await;
        assert_eq!(
            api_client(&slow.url, Duration::from_millis(50))
                .get(&["poems"], &[], None, None)
                .await,
            Err(ApiFailure::Unavailable)
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("an ephemeral port");
        let address = listener.local_addr().expect("a bound address");
        drop(listener);
        assert_eq!(
            api_client(&format!("http://{address}"), Duration::from_secs(2))
                .get(&["poems"], &[], None, None)
                .await,
            Err(ApiFailure::Unavailable)
        );
    }
}
