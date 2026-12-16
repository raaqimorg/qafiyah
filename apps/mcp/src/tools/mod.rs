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

use crate::api::{Api, Failure, Reply};
use crate::client_ip::caller_address;
use crate::observability::metrics::{Metrics, Outcome, Tool};
use crate::observability::tracing::{TARGET, mark_failed};
use results::{Kind, Subject};
use slugs::is_poem_slug;

const INSTRUCTIONS: &str = "Qafiyah (qafiyah.com) is an open catalog of Arabic poetry: poems, poets, eras, meters, rhymes, themes, collections, and the feelings that verses express. Search in Arabic. Quote verses exactly as the tools give them, never from memory, and give the qafiyah.com url of each poem or poet you quote.";

type Query = Vec<(&'static str, String)>;

#[derive(Clone)]
pub struct Catalog {
    api: Api,
    trusted: Arc<[IpNet]>,
    metrics: Metrics,
    max_poem_chars: usize,
}

fn success(value: &Value) -> CallToolResult {
    CallToolResult::success(vec![ContentBlock::text(value.to_string())])
}

fn error(text: String) -> CallToolResult {
    CallToolResult::error(vec![ContentBlock::text(text)])
}

fn outcome_of(failure: &Failure) -> Outcome {
    match failure {
        Failure::RateLimited { .. } => Outcome::Refused,
        Failure::BadRequest(_) => Outcome::BadInput,
        Failure::NotFound => Outcome::NotFound,
        Failure::Unavailable => Outcome::Unavailable,
    }
}

fn shaped(body: &str, shape: impl FnOnce(&mut Value)) -> Option<Value> {
    let mut value: Value = serde_json::from_str(body).ok()?;
    shape(&mut value);
    Some(value)
}

fn push(query: &mut Query, name: &'static str, value: Option<String>) {
    if let Some(value) = value {
        query.push((name, value));
    }
}

fn push_all(query: &mut Query, name: &'static str, values: &[String]) {
    query.extend(values.iter().map(|value| (name, value.clone())));
}

fn moved(tool: Tool, subject: Subject, location: &str) -> (Outcome, CallToolResult) {
    let kind = match subject {
        Subject::Poem => Some(Kind::Poem),
        Subject::Poet => Some(Kind::Poet),
        Subject::Term | Subject::Feeling | Subject::Catalog => None,
    };
    let slug = location
        .split('?')
        .next()
        .and_then(|path| path.rsplit('/').next())
        .filter(|slug| is_poem_slug(slug));
    match (kind, slug) {
        (Some(kind), Some(slug)) => (
            Outcome::Ok,
            success(&results::moved(kind, slug, tool.name())),
        ),
        _ => (
            Outcome::Unavailable,
            error(results::failure_text(&Failure::Unavailable, subject)),
        ),
    }
}

impl Catalog {
    fn tool_router() -> ToolRouter<Self> {
        let mut router = Self::search_router();
        router.merge(Self::poems_router());
        router.merge(Self::poets_router());
        router.merge(Self::taxonomies_router());
        router.merge(Self::feelings_router());
        router
    }

    pub fn new(api: Api, trusted: Arc<[IpNet]>, metrics: Metrics, max_poem_chars: usize) -> Self {
        Self {
            api,
            trusted,
            metrics,
            max_poem_chars,
        }
    }

    fn refuse(&self, tool: Tool, slug: &str, subject: Subject) -> CallToolResult {
        self.metrics.observe_call(tool, Outcome::BadInput, 0.0);
        error(results::bad_slug_text(slug, subject))
    }

    async fn run(
        &self,
        tool: Tool,
        subject: Subject,
        parts: &Parts,
        segments: &[&str],
        query: &Query,
        shape: impl FnOnce(&str) -> Option<Value>,
    ) -> CallToolResult {
        let started = Instant::now();
        let peer = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|ConnectInfo(address)| address.ip());
        let caller = caller_address(&parts.headers, peer, &self.trusted);
        let span = tracing::info_span!(
            target: TARGET,
            "tool",
            "otel.name" = format!("tool {}", tool.name()),
            "otel.kind" = "server",
            tool = tool.name(),
        );
        let reply = self
            .api
            .get(segments, query, caller)
            .instrument(span.clone())
            .await;
        let (outcome, result) = match reply {
            Ok(Reply::Found(body)) => match shape(&body) {
                Some(value) => (Outcome::Ok, success(&value)),
                None => (
                    Outcome::Unavailable,
                    error(results::failure_text(&Failure::Unavailable, subject)),
                ),
            },
            Ok(Reply::Moved(location)) => moved(tool, subject, &location),
            Err(failure) => (
                outcome_of(&failure),
                error(results::failure_text(&failure, subject)),
            ),
        };
        if outcome == Outcome::Unavailable {
            mark_failed(&span);
            tracing::warn!(tool = tool.name(), "the API call failed");
        }
        self.metrics
            .observe_call(tool, outcome, started.elapsed().as_secs_f64());
        result
    }
}

#[tool_handler]
impl ServerHandler for Catalog {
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

    use super::feelings::FeelingVersesInput;
    use super::poems::PoemInput;
    use super::poets::PoetInput;
    use super::results::failure_text;
    use super::slugs::{FOUR_LETTER_PATTERN, TERM_PATTERN};
    use super::*;
    use crate::test_support::{
        FakeApi, catalog, catalog_with, histogram_count, parts, scrape, serving, text,
    };

    #[tokio::test]
    async fn a_slug_outside_its_pattern_makes_no_api_call() {
        let fake = serving(json!({})).await;
        let poem = catalog(&fake)
            .get_poem(
                Parameters(PoemInput {
                    slug: "../../account/sessions".into(),
                }),
                parts(),
            )
            .await
            .expect("a result");
        assert_eq!(poem.is_error, Some(true));
        let feeling = catalog(&fake)
            .feeling_verses(
                Parameters(FeelingVersesInput {
                    slug: "A/b".into(),
                    cursor: None,
                }),
                parts(),
            )
            .await
            .expect("a result");
        assert_eq!(feeling.is_error, Some(true));
        assert!(fake.requests().await.is_empty());
    }

    #[tokio::test]
    async fn a_moved_poem_answers_the_new_slug_and_link_with_one_call() {
        let fake = FakeApi::serving(
            StatusCode::MOVED_PERMANENTLY,
            &[("location", "/v1/poems/Wxyz")],
            "",
        )
        .await;
        let result = catalog(&fake)
            .get_poem(
                Parameters(PoemInput {
                    slug: "Abcd".into(),
                }),
                parts(),
            )
            .await
            .expect("a result");
        assert_ne!(result.is_error, Some(true));
        let text = text(&result);
        assert!(text.contains("Wxyz"), "{text}");
        assert!(text.contains("https://qafiyah.com/poems/Wxyz"), "{text}");
        assert_eq!(fake.requests().await.len(), 1);
    }

    #[tokio::test]
    async fn api_failures_become_tool_errors() {
        for (status, headers, failure) in [
            (
                StatusCode::TOO_MANY_REQUESTS,
                &[("retry-after", "30")][..],
                Failure::RateLimited {
                    retry_after: Some(30),
                },
            ),
            (StatusCode::BAD_REQUEST, &[][..], Failure::BadRequest(None)),
            (StatusCode::NOT_FOUND, &[][..], Failure::NotFound),
            (
                StatusCode::SERVICE_UNAVAILABLE,
                &[][..],
                Failure::Unavailable,
            ),
        ] {
            let fake = FakeApi::serving(status, headers, "").await;
            let result = catalog(&fake)
                .get_poet(
                    Parameters(PoetInput {
                        slug: "Wxyz".into(),
                    }),
                    parts(),
                )
                .await
                .expect("a result");
            assert_eq!(result.is_error, Some(true), "{status}");
            assert_eq!(
                text(&result),
                failure_text(&failure, Subject::Poet),
                "{status}"
            );
        }
    }

    #[tokio::test]
    async fn each_call_is_recorded_once_with_its_outcome() {
        let fake = serving(json!({ "data": { "slug": "Abcd", "verses": [] } })).await;
        let metrics = Metrics::default();
        let catalog = catalog_with(&fake, metrics.clone());
        let _ok = catalog
            .get_poem(
                Parameters(PoemInput {
                    slug: "Abcd".into(),
                }),
                parts(),
            )
            .await;
        let _bad = catalog
            .get_poem(
                Parameters(PoemInput {
                    slug: "bad!".into(),
                }),
                parts(),
            )
            .await;
        let families = scrape(&metrics).await;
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

    #[test]
    fn slug_inputs_carry_the_api_patterns_in_their_schemas() {
        let tools = Catalog::tool_router().list_all();
        for (name, pattern) in [
            ("get_poem", FOUR_LETTER_PATTERN),
            ("get_poet", FOUR_LETTER_PATTERN),
            ("feeling_verses", TERM_PATTERN),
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
        for tool in Catalog::tool_router().list_all() {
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
        for tool in Catalog::tool_router().list_all() {
            let schema = serde_json::to_value(tool.input_schema.as_ref()).expect("a schema");
            for (name, property) in schema["properties"].as_object().into_iter().flatten() {
                if property.get("type").is_none() {
                    found.push(format!("{}/{name}", tool.name));
                }
            }
        }
        assert!(found.is_empty(), "directories flag these: {found:?}");
    }

    #[test]
    fn every_tool_has_a_title() {
        for tool in Catalog::tool_router().list_all() {
            assert!(
                tool.annotations.and_then(|a| a.title).is_some(),
                "{}",
                tool.name
            );
        }
    }

    #[test]
    fn every_tool_is_read_only() {
        let tools = Catalog::tool_router().list_all();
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
