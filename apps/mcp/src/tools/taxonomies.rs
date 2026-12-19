use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;

use super::results::Subject;
use super::{LOCALE_DESCRIPTION, LOCALE_PATTERN, McpServer, QueryParams, add_param};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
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
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListTermsInput {
    #[schemars(
        description = "Which taxonomy to list: eras, meters, rhymes, themes, poemTypes, or collections."
    )]
    pub taxonomy: Taxonomy,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = LOCALE_DESCRIPTION,
        regex(pattern = LOCALE_PATTERN)
    )]
    pub locale: Option<String>,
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
        let mut query_params = QueryParams::new();
        add_param(&mut query_params, "locale", input.locale);
        Ok(self
            .call_api(
                Tool::ListTerms,
                Some(Subject::Term),
                &request_parts,
                &[input.taxonomy.as_path_segment()],
                &query_params,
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
    use crate::tools::feelings::ListFeelingsInput;

    #[tokio::test]
    async fn the_term_and_feeling_lists_call_their_paths_and_add_no_links() {
        for (taxonomy, path) in [
            (Taxonomy::Rhymes, "/v1/rhymes"),
            (Taxonomy::PoemTypes, "/v1/poem-types"),
        ] {
            let fake = serving(json!({ "data": [{ "slug": "lam" }] })).await;
            let result = server(&fake)
                .list_terms(
                    Parameters(ListTermsInput {
                        taxonomy,
                        locale: None,
                    }),
                    request_parts(),
                )
                .await
                .expect("a result");
            assert!(body(&result)["data"][0].get("url").is_none());
            assert_eq!(only_request(&fake).await.path_and_query, path);
        }
        let fake = serving(json!({ "data": [{ "slug": "longing" }] })).await;
        let result = server(&fake)
            .list_feelings(
                Parameters(ListFeelingsInput {
                    locale: Some("en".into()),
                }),
                request_parts(),
            )
            .await
            .expect("a result");
        assert!(body(&result)["data"][0].get("url").is_none());
        assert_eq!(
            only_request(&fake).await.path_and_query,
            "/v1/feelings?locale=en"
        );
    }
}
