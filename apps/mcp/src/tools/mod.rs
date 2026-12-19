pub mod feelings;
pub mod poems;
pub mod poets;
pub mod results;
pub mod search;
pub mod slugs;
pub mod taxonomies;

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Instant;

use axum::extract::ConnectInfo;
use axum::http::request::Parts;
use ipnet::IpNet;
use rmcp::handler::server::router::tool::ToolRouter;
use rmcp::model::{CallToolResult, ContentBlock, Implementation, ServerCapabilities, ServerConfig};
use rmcp::{ServerHandler, tool_handler};
use serde_json::Value;
use tracing::Instrument;

use crate::api::{ApiClient, ApiFailure, ApiReply};
use crate::client_ip::forwarded_client_ip;
use crate::observability::metrics::{Metrics, Outcome, Tool};
use crate::observability::tracing::{TARGET, mark_failed};
use results::{Page, SiteUrl, Subject};
use slugs::is_four_letter_slug;

const INSTRUCTIONS: &str = "Qafiyah (qafiyah.com) is a catalog of Arabic poetry, from the pre-Islamic era to the present: poems, poets, eras, meters, rhymes, themes, collections, and the feelings that verses express. Search in Arabic. Quote verses exactly as the tools give them, never from memory, and give the qafiyah.com url of each poem or poet you quote.";

type QueryParams = Vec<(&'static str, String)>;

pub const LOCALE_PATTERN: &str = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$";

const LOCALE_DESCRIPTION: &str = "A locale such as en, for translated titles, names, terms, and biographies. Verses stay in Arabic. Arabic when left out, or for a locale without a translation.";

#[derive(Clone)]
pub struct McpServer {
    api: ApiClient,
    trusted_proxies: Arc<[IpNet]>,
    metrics: Metrics,
    site_url: SiteUrl,
    max_poem_character_count: usize,
}

fn success(value: &Value) -> CallToolResult {
    CallToolResult::success(vec![ContentBlock::text(value.to_string())])
}

fn error(text: String) -> CallToolResult {
    CallToolResult::error(vec![ContentBlock::text(text)])
}

impl From<&ApiFailure> for Outcome {
    fn from(failure: &ApiFailure) -> Self {
        match failure {
            ApiFailure::RateLimited { .. } => Self::Refused,
            ApiFailure::BadRequest(_) => Self::BadInput,
            ApiFailure::NotFound => Self::NotFound,
            ApiFailure::Unavailable => Self::Unavailable,
            ApiFailure::BadResponse => Self::BadResponse,
        }
    }
}

fn parse_and_shape(body: &str, shape: impl FnOnce(&mut Value)) -> Option<Value> {
    let mut value: Value = serde_json::from_str(body).ok()?;
    shape(&mut value);
    Some(value)
}

fn add_param(query_params: &mut QueryParams, name: &'static str, value: Option<String>) {
    if let Some(value) = value {
        query_params.push((name, value));
    }
}

fn add_repeated_param(query_params: &mut QueryParams, name: &'static str, values: &[String]) {
    query_params.extend(values.iter().map(|value| (name, value.clone())));
}

fn former_slug_outcome(
    site: &SiteUrl,
    tool: Tool,
    subject: Option<Subject>,
    location: &str,
) -> (Outcome, CallToolResult) {
    let slug = location
        .split('?')
        .next()
        .and_then(|path| path.rsplit('/').next())
        .filter(|slug| is_four_letter_slug(slug));
    let url = match (subject, slug) {
        (Some(Subject::Poem), Some(slug)) => Some(site.page(Page::Poem, slug)),
        (Some(Subject::Poet), Some(slug)) => Some(site.page(Page::Poet, slug)),
        _ => None,
    };
    match (slug, url) {
        (Some(slug), Some(url)) => (
            Outcome::Ok,
            success(&results::former_slug_json(slug, &url, tool.name())),
        ),
        _ => (
            Outcome::BadResponse,
            error(results::failure_text(&ApiFailure::BadResponse, subject)),
        ),
    }
}

impl McpServer {
    fn tool_router() -> ToolRouter<Self> {
        let mut router = Self::search_router();
        router.merge(Self::poems_router());
        router.merge(Self::poets_router());
        router.merge(Self::taxonomies_router());
        router.merge(Self::feelings_router());
        router
    }

    pub fn new(
        api: ApiClient,
        trusted_proxies: Arc<[IpNet]>,
        metrics: Metrics,
        site_url: SiteUrl,
        max_poem_character_count: usize,
    ) -> Self {
        Self {
            api,
            trusted_proxies,
            metrics,
            site_url,
            max_poem_character_count,
        }
    }

    fn reject_slug(&self, tool: Tool, slug: &str, subject: Subject) -> CallToolResult {
        self.metrics.observe_call(tool, Outcome::BadInput, 0.0);
        error(results::bad_slug_text(slug, subject))
    }

    async fn call_api(
        &self,
        tool: Tool,
        subject: Option<Subject>,
        request_parts: &Parts,
        path_segments: &[&str],
        query_params: &QueryParams,
        shape: impl FnOnce(&str, &SiteUrl) -> Option<Value>,
    ) -> CallToolResult {
        let started = Instant::now();
        let peer = request_parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|ConnectInfo(address)| address.ip());
        let client_ip = forwarded_client_ip(&request_parts.headers, peer, &self.trusted_proxies);
        let request_id = request_parts
            .headers
            .get("x-request-id")
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default();
        let span = tracing::info_span!(
            target: TARGET,
            "tool",
            "otel.name" = format!("tool {}", tool.name()),
            "otel.kind" = "server",
            tool = tool.name(),
            request_id,
        );
        let reply = self
            .api
            .get(path_segments, query_params, client_ip)
            .instrument(span.clone())
            .await;
        let (outcome, result) = match reply {
            Ok(ApiReply::Body { text, language }) => {
                match shape(&text, &self.site_url.in_language(language.as_deref())) {
                    Some(value) => (Outcome::Ok, success(&value)),
                    None => (
                        Outcome::BadResponse,
                        error(results::failure_text(&ApiFailure::BadResponse, subject)),
                    ),
                }
            }
            Ok(ApiReply::FormerSlug(location)) => {
                former_slug_outcome(&self.site_url, tool, subject, &location)
            }
            Err(failure) => (
                Outcome::from(&failure),
                error(results::failure_text(&failure, subject)),
            ),
        };
        match outcome {
            Outcome::Unavailable => {
                mark_failed(&span);
                tracing::warn!(tool = tool.name(), "the API call failed");
            }
            Outcome::BadResponse => {
                mark_failed(&span);
                tracing::warn!(tool = tool.name(), "the API response could not be read");
            }
            Outcome::Ok | Outcome::BadInput | Outcome::Refused | Outcome::NotFound => {}
        }
        self.metrics
            .observe_call(tool, outcome, started.elapsed().as_secs_f64());
        result
    }
}

#[tool_handler]
impl ServerHandler for McpServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new("qafiyah", env!("CARGO_PKG_VERSION")))
            .with_instructions(INSTRUCTIONS)
    }
}

#[cfg(test)]
mod tests {
    use axum::http::StatusCode;
    use rmcp::handler::server::wrapper::Parameters;
    use serde_json::{Value, json};

    use super::feelings::ListFeelingVersesInput;
    use super::poems::PoemInput;
    use super::poets::PoetInput;
    use super::results::failure_text;
    use super::slugs::{FOUR_LETTER_PATTERN, TRANSLITERATED_SLUG_PATTERN};
    use super::*;
    use crate::test_support::{
        FakeApi, body, histogram_count, request_parts, scrape_metrics, server, server_with,
        serving, text,
    };

    #[tokio::test]
    async fn a_slug_outside_its_pattern_makes_no_api_call() {
        let fake = serving(json!({})).await;
        let poem = server(&fake)
            .get_poem(
                Parameters(PoemInput {
                    slug: "../../account/sessions".into(),
                    locale: None,
                }),
                request_parts(),
            )
            .await
            .expect("a result");
        assert_eq!(poem.is_error, Some(true));
        let feeling = server(&fake)
            .list_feeling_verses(
                Parameters(ListFeelingVersesInput {
                    slug: "A/b".into(),
                    cursor: None,
                    locale: None,
                }),
                request_parts(),
            )
            .await
            .expect("a result");
        assert_eq!(feeling.is_error, Some(true));
        assert!(fake.requests().await.is_empty());
    }

    #[tokio::test]
    async fn a_former_slug_answers_the_kept_slug_and_url_with_one_call() {
        let fake = FakeApi::serving(
            StatusCode::MOVED_PERMANENTLY,
            &[("location", "/v1/poems/Wxyz")],
            "",
        )
        .await;
        let result = server(&fake)
            .get_poem(
                Parameters(PoemInput {
                    slug: "Abcd".into(),
                    locale: None,
                }),
                request_parts(),
            )
            .await
            .expect("a result");
        assert_eq!(
            body(&result),
            json!({
                "isFormerSlug": true,
                "slug": "Wxyz",
                "url": "https://qafiyah.com/poems/Wxyz",
                "note": "The slug you sent is a former slug. Call get_poem again with the kept slug Wxyz.",
            })
        );
        assert_eq!(fake.requests().await.len(), 1);
    }

    #[tokio::test]
    async fn api_failures_become_tool_errors() {
        for (status, headers, failure) in [
            (
                StatusCode::TOO_MANY_REQUESTS,
                &[("retry-after", "30")][..],
                ApiFailure::RateLimited {
                    retry_after: Some(30),
                },
            ),
            (
                StatusCode::BAD_REQUEST,
                &[][..],
                ApiFailure::BadRequest(None),
            ),
            (StatusCode::NOT_FOUND, &[][..], ApiFailure::NotFound),
            (
                StatusCode::SERVICE_UNAVAILABLE,
                &[][..],
                ApiFailure::Unavailable,
            ),
        ] {
            let fake = FakeApi::serving(status, headers, "").await;
            let result = server(&fake)
                .get_poet(
                    Parameters(PoetInput {
                        slug: "Wxyz".into(),
                        locale: None,
                    }),
                    request_parts(),
                )
                .await
                .expect("a result");
            assert_eq!(result.is_error, Some(true), "{status}");
            assert_eq!(
                text(&result),
                failure_text(&failure, Some(Subject::Poet)),
                "{status}"
            );
        }
    }

    #[tokio::test]
    async fn each_call_is_recorded_once_with_its_outcome() {
        let fake = serving(json!({ "data": { "slug": "Abcd", "verses": [] } })).await;
        let metrics = Metrics::default();
        let server = server_with(&fake, metrics.clone());
        let _ok = server
            .get_poem(
                Parameters(PoemInput {
                    slug: "Abcd".into(),
                    locale: None,
                }),
                request_parts(),
            )
            .await;
        let _bad = server
            .get_poem(
                Parameters(PoemInput {
                    slug: "bad!".into(),
                    locale: None,
                }),
                request_parts(),
            )
            .await;
        let families = scrape_metrics(&metrics).await;
        for outcome in ["ok", "bad_input"] {
            assert_eq!(
                histogram_count(
                    &families,
                    "mcp_tool_call_duration_seconds",
                    &[("tool", "get_poem"), ("outcome", outcome)]
                ),
                1,
                "{outcome}"
            );
        }
    }

    #[tokio::test]
    async fn an_unreadable_response_is_recorded_apart_from_an_outage() {
        for (status, response_body, outcome) in [
            (StatusCode::OK, "not json", "bad_response"),
            (StatusCode::SERVICE_UNAVAILABLE, "", "unavailable"),
        ] {
            let fake = FakeApi::serving(status, &[], response_body).await;
            let metrics = Metrics::default();
            let result = server_with(&fake, metrics.clone())
                .get_poem(
                    Parameters(PoemInput {
                        slug: "Abcd".into(),
                        locale: None,
                    }),
                    request_parts(),
                )
                .await
                .expect("a result");
            assert_eq!(result.is_error, Some(true), "{status}");
            let families = scrape_metrics(&metrics).await;
            assert_eq!(
                histogram_count(
                    &families,
                    "mcp_tool_call_duration_seconds",
                    &[("tool", "get_poem"), ("outcome", outcome)]
                ),
                1,
                "{status}"
            );
        }
    }

    #[test]
    fn slug_inputs_carry_the_api_patterns_in_their_schemas() {
        let tools = McpServer::tool_router().list_all();
        for (name, pattern) in [
            ("get_poem", FOUR_LETTER_PATTERN),
            ("get_poet", FOUR_LETTER_PATTERN),
            ("list_feeling_verses", TRANSLITERATED_SLUG_PATTERN),
        ] {
            let tool = tools
                .iter()
                .find(|tool| tool.name == name)
                .expect("the tool");
            let schema = serde_json::to_value(tool.input_schema.as_ref()).expect("a schema");
            assert_eq!(
                schema.pointer("/properties/slug/pattern"),
                Some(&json!(pattern)),
                "{name}"
            );
        }
    }

    fn type_arrays(value: &Value, at: &str, found: &mut Vec<String>) {
        match value {
            Value::Object(map) => {
                for (key, child) in map {
                    if key == "type" && child.is_array() {
                        found.push(at.to_string());
                    }
                    type_arrays(child, &format!("{at}/{key}"), found);
                }
            }
            Value::Array(items) => {
                for (index, child) in items.iter().enumerate() {
                    type_arrays(child, &format!("{at}/{index}"), found);
                }
            }
            Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => {}
        }
    }

    #[test]
    fn no_input_schema_uses_a_type_array() {
        let mut found = Vec::new();
        for tool in McpServer::tool_router().list_all() {
            let schema = serde_json::to_value(tool.input_schema.as_ref()).expect("a schema");
            type_arrays(&schema, &tool.name, &mut found);
        }
        assert!(
            found.is_empty(),
            "single-type dialects reject these: {found:?}"
        );
    }

    #[test]
    fn every_input_property_has_a_type() {
        let mut found = Vec::new();
        for tool in McpServer::tool_router().list_all() {
            let schema = serde_json::to_value(tool.input_schema.as_ref()).expect("a schema");
            for (name, property) in schema["properties"].as_object().into_iter().flatten() {
                if property.get("type").is_none() {
                    found.push(format!("{}/{name}", tool.name));
                }
            }
        }
        assert!(found.is_empty(), "directories flag these: {found:?}");
    }

    fn non_camel_case_names(value: &Value, at: &str, found: &mut Vec<String>) {
        match value {
            Value::Object(map) => {
                for (key, child) in map {
                    if key == "properties" {
                        for name in child
                            .as_object()
                            .into_iter()
                            .flatten()
                            .map(|(name, _)| name)
                        {
                            if name.contains(['_', '-']) {
                                found.push(format!("{at}/{name}"));
                            }
                        }
                    }
                    if key == "enum" {
                        for item in child.as_array().into_iter().flatten() {
                            if item.as_str().is_some_and(|item| item.contains(['_', '-'])) {
                                found.push(format!("{at}={item}"));
                            }
                        }
                    }
                    non_camel_case_names(child, &format!("{at}/{key}"), found);
                }
            }
            Value::Array(items) => {
                for (index, child) in items.iter().enumerate() {
                    non_camel_case_names(child, &format!("{at}/{index}"), found);
                }
            }
            Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => {}
        }
    }

    #[test]
    fn every_input_property_and_value_is_camel_case() {
        let mut found = Vec::new();
        for tool in McpServer::tool_router().list_all() {
            let schema = serde_json::to_value(tool.input_schema.as_ref()).expect("a schema");
            non_camel_case_names(&schema, &tool.name, &mut found);
        }
        assert!(found.is_empty(), "JSON on the wire is camelCase: {found:?}");
    }

    #[test]
    fn every_input_with_properties_refuses_unknown_ones() {
        let mut found = Vec::new();
        for tool in McpServer::tool_router().list_all() {
            let schema = serde_json::to_value(tool.input_schema.as_ref()).expect("a schema");
            let has_properties = schema["properties"]
                .as_object()
                .is_some_and(|properties| !properties.is_empty());
            if has_properties && schema["additionalProperties"] != Value::Bool(false) {
                found.push(tool.name.to_string());
            }
        }
        assert!(
            found.is_empty(),
            "a misspelled argument must not pass silently: {found:?}"
        );
    }

    #[test]
    fn every_tool_has_a_title() {
        for tool in McpServer::tool_router().list_all() {
            assert!(
                tool.annotations.and_then(|a| a.title).is_some(),
                "{}",
                tool.name
            );
        }
    }

    #[test]
    fn every_tool_is_read_only() {
        let tools = McpServer::tool_router().list_all();
        assert_eq!(tools.len(), 9);
        for tool in tools {
            assert_eq!(
                tool.annotations.and_then(|a| a.read_only_hint),
                Some(true),
                "{}",
                tool.name
            );
        }
    }
}
