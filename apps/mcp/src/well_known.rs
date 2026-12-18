use axum::Router;
use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;

use crate::config::{PRODUCTION_API_URL, PRODUCTION_MCP_URL, PRODUCTION_SITE_URL};

pub const SITE_NAME_EN: &str = "Qafiyah";
pub const WELL_KNOWN_CACHE_CONTROL: &str = "public, max-age=3600";

const PLAIN_TEXT: &str = "text/plain; charset=utf-8";

const LLMS_TEMPLATE: &str = include_str!("../../../well-known/llms.mcp.md");

const ROBOTS_TEMPLATE: &str = include_str!("../../../well-known/robots.mcp.txt");

fn fill(template: &str) -> String {
    let mcp_origin = PRODUCTION_MCP_URL
        .strip_suffix("/mcp")
        .unwrap_or(PRODUCTION_MCP_URL);
    template
        .replace("{NAME}", SITE_NAME_EN)
        .replace("{MCP_URL}", PRODUCTION_MCP_URL)
        .replace("{MCP}", mcp_origin)
        .replace("{API}", PRODUCTION_API_URL)
        .replace("{SITE}", PRODUCTION_SITE_URL)
}

fn text_response(body: String) -> Response {
    (
        [
            (header::CONTENT_TYPE, HeaderValue::from_static(PLAIN_TEXT)),
            (
                header::CACHE_CONTROL,
                HeaderValue::from_static(WELL_KNOWN_CACHE_CONTROL),
            ),
        ],
        body,
    )
        .into_response()
}

pub fn router() -> Router {
    Router::new()
        .route(
            "/llms.txt",
            get(|| async { text_response(fill(LLMS_TEMPLATE)) }),
        )
        .route(
            "/robots.txt",
            get(|| async { text_response(fill(ROBOTS_TEMPLATE)) }),
        )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fills_every_placeholder_of_both_files() {
        for template in [LLMS_TEMPLATE, ROBOTS_TEMPLATE] {
            let body = fill(template);
            assert!(!body.contains('{'), "unfilled placeholder in {body}");
        }
    }

    #[test]
    fn robots_lets_crawlers_read_llms_and_nothing_else() {
        let body = fill(ROBOTS_TEMPLATE);
        assert!(body.contains("Allow: /llms.txt"));
        assert!(body.contains("Disallow: /"));
        assert!(body.contains("https://mcp.qafiyah.com/llms.txt"));
    }

    #[test]
    fn llms_names_the_endpoint() {
        assert!(fill(LLMS_TEMPLATE).contains("Endpoint: https://mcp.qafiyah.com/mcp"));
    }
}
