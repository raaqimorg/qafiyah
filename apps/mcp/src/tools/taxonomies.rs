use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;

use super::results::Subject;
use super::{Catalog, Query};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "kebab-case")]
#[schemars(inline)]
pub enum TermKind {
    Eras,
    Meters,
    Rhymes,
    Themes,
    PoemTypes,
    Collections,
}

impl TermKind {
    fn segment(&self) -> &'static str {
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
pub struct ListTermsInput {
    #[schemars(description = "Which list of terms to get.")]
    pub kind: TermKind,
}

#[tool_router(router = taxonomies_router, vis = "pub(super)")]
impl Catalog {
    #[tool(
        name = "list_terms",
        description = "List one kind of term in Qafiyah's catalog (eras, meters, rhymes, themes, poem types, or collections), with each term's slug and counts. Use the slugs to filter list_poems, list_poets, and search.",
        annotations(title = "List terms", read_only_hint = true)
    )]
    pub(super) async fn list_terms(
        &self,
        Parameters(input): Parameters<ListTermsInput>,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        Ok(self
            .run(
                Tool::ListTerms,
                Subject::Term,
                &parts,
                &[input.kind.segment()],
                &Query::new(),
                |body| serde_json::from_str(body).ok(),
            )
            .await)
    }
}

#[cfg(test)]
mod tests {
    use rmcp::handler::server::wrapper::Parameters;
    use serde_json::json;

    use super::*;
    use crate::test_support::{body, catalog, only_request, parts, serving};

    #[tokio::test]
    async fn the_term_and_feeling_lists_call_their_paths_and_add_no_links() {
        for (kind, path) in [
            (TermKind::Rhymes, "/v1/rhymes"),
            (TermKind::PoemTypes, "/v1/poem-types"),
        ] {
            let fake = serving(json!({ "data": [{ "slug": "lam" }] })).await;
            let result = catalog(&fake)
                .list_terms(Parameters(ListTermsInput { kind }), parts())
                .await
                .expect("a result");
            assert!(body(&result)["data"][0].get("url").is_none());
            assert_eq!(only_request(&fake).await.path_and_query, path);
        }
        let fake = serving(json!({ "data": [{ "slug": "longing" }] })).await;
        let result = catalog(&fake)
            .list_feelings(parts())
            .await
            .expect("a result");
        assert!(body(&result)["data"][0].get("url").is_none());
        assert_eq!(only_request(&fake).await.path_and_query, "/v1/feelings");
    }
}
