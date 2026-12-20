use std::sync::OnceLock;

use axum::Router;
use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;

use crate::API_V1_PREFIX;
use crate::features::site::handlers::API_DOCS_PATH;
use crate::state::AppState;

const SCALAR_SCRIPT_PATH: &str = "/docs/scalar-api-reference-1.68.0.js";
const SCALAR_SCRIPT: &[u8] = include_bytes!("../../../vendor/scalar/api-reference-1.68.0.js");
const SCALAR_SCRIPT_CACHE_CONTROL: &str = "public, max-age=31536000, immutable";

#[expect(
    clippy::expect_used,
    reason = "a built document is always serializable"
)]
fn serialized_document() -> &'static str {
    static DOCUMENT: OnceLock<String> = OnceLock::new();
    DOCUMENT.get_or_init(|| {
        serde_json::to_string(&crate::build_openapi_document())
            .expect("a built document is always serializable")
    })
}

async fn get_openapi_document() -> Response {
    (
        [(
            header::CONTENT_TYPE,
            HeaderValue::from_static("application/json"),
        )],
        serialized_document(),
    )
        .into_response()
}

const REFERENCE_HTML: &str = r#"<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>API Reference</title>
  </head>
  <body>
    <div id="app"></div>
    <script src="/v1/docs/scalar-api-reference-1.68.0.js"></script>
    <script>
      Scalar.createApiReference('#app', { url: '/v1/openapi.json', withDefaultFonts: false })
    </script>
  </body>
</html>
"#;

async fn get_reference_page() -> Response {
    (
        [(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/html;charset=utf-8"),
        )],
        REFERENCE_HTML,
    )
        .into_response()
}

async fn get_scalar_script() -> Response {
    (
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("text/javascript; charset=utf-8"),
            ),
            (
                header::CACHE_CONTROL,
                HeaderValue::from_static(SCALAR_SCRIPT_CACHE_CONTROL),
            ),
        ],
        SCALAR_SCRIPT,
    )
        .into_response()
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/openapi.json", get(get_openapi_document))
        .route(API_DOCS_PATH, get(get_reference_page))
}

pub fn script_router() -> Router<AppState> {
    Router::new().route(
        &format!("{API_V1_PREFIX}{SCALAR_SCRIPT_PATH}"),
        get(get_scalar_script),
    )
}

#[cfg(test)]
mod tests {
    use serde_json::Value;
    use sha2::{Digest, Sha256};

    use super::*;

    #[test]
    fn serves_the_document_the_handlers_declare() {
        let served: Value = serde_json::from_str(serialized_document()).expect("valid json");
        let generated =
            serde_json::to_value(crate::build_openapi_document()).expect("serializable");
        assert_eq!(served, generated);
    }

    #[test]
    fn the_server_url_is_relative_to_wherever_the_document_is_served() {
        let spec: Value = serde_json::from_str(serialized_document()).expect("valid json");
        assert_eq!(spec["servers"][0]["url"], API_V1_PREFIX);
        assert!(spec["paths"]["/meters"].is_object());
    }

    fn quoted_after<'a>(html: &'a str, marker: &str) -> &'a str {
        let (_, rest) = html.split_once(marker).expect("marker in the page");
        let (value, _) = rest
            .split_once(['\'', '"'])
            .expect("closing quote after the marker");
        value
    }

    #[test]
    fn the_reference_page_loads_the_document_under_the_api_prefix() {
        let url = quoted_after(REFERENCE_HTML, "url: '");
        assert_eq!(url, format!("{API_V1_PREFIX}/openapi.json"));
        assert!(url.starts_with(API_V1_PREFIX));
    }

    #[test]
    fn the_reference_page_loads_the_scalar_script_that_the_api_serves() {
        let src = quoted_after(REFERENCE_HTML, "<script src=\"");
        assert!(src.starts_with(API_V1_PREFIX));
        assert_eq!(src, format!("{API_V1_PREFIX}{SCALAR_SCRIPT_PATH}"));
    }

    #[test]
    fn the_vendored_scalar_script_matches_the_pinned_npm_release() {
        let digest: String = Sha256::digest(SCALAR_SCRIPT)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        assert_eq!(
            digest,
            "6a1407db14f57f7be9c98464b6d7e8899ba417c63b0d81363db2efb3e1022e1f"
        );
    }
}
