use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;

use super::results::Subject;
use super::{McpServer, QueryParams};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
#[schemars(inline)]
pub enum Taxonomy {
    Eras,
    Meters,
    Rhymes,
    Themes,
    PoemTypes,
    Collections,
}

impl Taxonomy {
    fn as_path_segment(&self) -> &'static str {
        match self {
            Self::Eras => "eras",
            Self::Meters => "meters",
            Self::Rhymes => "rhymes",
            Self::Themes => "themes",
            Self::PoemTypes => "poem-types",
            Self::Collections => "collections",
        }
    }
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ListTermsInput {
    #[schemars(
        description = "Which taxonomy to list: eras, meters, rhymes, themes, poemTypes, or collections."
    )]
    pub taxonomy: Taxonomy,
}

#[tool_router(router = taxonomies_router, vis = "pub(super)")]
impl McpServer {
    #[tool(
        name = "list_terms",
        description = "List the terms of one taxonomy (eras, meters, rhymes, themes, poem types, or collections), with each term's slug, poem count, and poet count where there is one. Use the slugs to filter list_poems, list_poets, and search.",
        annotations(title = "List terms", read_only_hint = true)
    )]
    pub(super) async fn list_terms(
        &self,
        Parameters(input): Parameters<ListTermsInput>,
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        Ok(self
            .call_api(
                Tool::ListTerms,
                Some(Subject::Term),
                &request_parts,
                &[input.taxonomy.as_path_segment()],
                &QueryParams::new(),
                |body, _| serde_json::from_str(body).ok(),
            )
            .await)
    }
}

#[cfg(test)]
mod tests {
    use rmcp::handler::server::wrapper::Parameters;
    use serde_json::json;

    use super::*;
    use crate::test_support::{body, only_request, request_parts, server, serving};

    #[tokio::test]
    async fn the_term_and_feeling_lists_call_their_paths_and_add_no_links() {
        for (taxonomy, path) in [
            (Taxonomy::Rhymes, "/v1/rhymes"),
            (Taxonomy::PoemTypes, "/v1/poem-types"),
        ] {
            let fake = serving(json!({ "data": [{ "slug": "lam" }] })).await;
            let result = server(&fake)
                .list_terms(Parameters(ListTermsInput { taxonomy }), request_parts())
                .await
                .expect("a result");
            assert!(body(&result)["data"][0].get("url").is_none());
            assert_eq!(only_request(&fake).await.path_and_query, path);
        }
        let fake = serving(json!({ "data": [{ "slug": "longing" }] })).await;
        let result = server(&fake)
            .list_feelings(request_parts())
            .await
            .expect("a result");
        assert!(body(&result)["data"][0].get("url").is_none());
        assert_eq!(only_request(&fake).await.path_and_query, "/v1/feelings");
    }
}
