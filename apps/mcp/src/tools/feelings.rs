use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

use super::results::{Kind, Subject, each_at, link_at};
use super::slugs::{TERM_PATTERN, is_term_slug};
use super::{Catalog, Query, push, shaped};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
pub struct FeelingVersesInput {
    #[schemars(
        description = "The feeling's slug, from list_feelings.",
        regex(pattern = TERM_PATTERN)
    )]
    pub slug: String,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The `nextCursor` or `previousCursor` of an earlier result, for the page after or before it."
    )]
    pub cursor: Option<String>,
}

pub fn shape_feeling_verses(response: &mut Value) {
    for verse in each_at(response, "/data") {
        link_at(verse, "/poem", Kind::Poem);
        link_at(verse, "/poet", Kind::Poet);
    }
}

#[tool_router(router = feelings_router, vis = "pub(super)")]
impl Catalog {
    #[tool(
        name = "list_feelings",
        description = "List the feelings that Qafiyah classifies verses by, with each feeling's slug. Use a slug with feeling_verses.",
        annotations(title = "List feelings", read_only_hint = true)
    )]
    pub(super) async fn list_feelings(
        &self,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        Ok(self
            .run(
                Tool::ListFeelings,
                Subject::Feeling,
                &parts,
                &["feelings"],
                &Query::new(),
                |body| serde_json::from_str(body).ok(),
            )
            .await)
    }

    #[tool(
        name = "feeling_verses",
        description = "List verses of Qafiyah's catalog that express one feeling, by the feeling's slug. Get valid slugs from list_feelings first. Quote verses exactly as the result gives them, and give each poem's url.",
        annotations(title = "Feeling verses", read_only_hint = true)
    )]
    pub(super) async fn feeling_verses(
        &self,
        Parameters(input): Parameters<FeelingVersesInput>,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        if !is_term_slug(&input.slug) {
            return Ok(self.refuse(Tool::FeelingVerses, &input.slug, Subject::Feeling));
        }
        let mut query = Query::new();
        push(&mut query, "cursor", input.cursor);
        Ok(self
            .run(
                Tool::FeelingVerses,
                Subject::Feeling,
                &parts,
                &["feelings", &input.slug, "verses"],
                &query,
                |body| shaped(body, shape_feeling_verses),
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
    async fn feeling_verses_links_each_poem_and_poet() {
        let fake = serving(json!({ "data": [{
            "poem": { "slug": "Abcd" },
            "poet": { "slug": "Wxyz" },
            "parts": ["a", "b"],
        }]}))
        .await;
        let input = FeelingVersesInput {
            slug: "longing".into(),
            cursor: Some("eyJhZnRlciI6NjB9".into()),
        };
        let result = catalog(&fake)
            .feeling_verses(Parameters(input), parts())
            .await
            .expect("a result");
        let value = body(&result);
        assert_eq!(
            value["data"][0]["poem"]["url"],
            "https://qafiyah.com/poems/Abcd"
        );
        assert_eq!(
            value["data"][0]["poet"]["url"],
            "https://qafiyah.com/poets/Wxyz"
        );
        assert_eq!(
            only_request(&fake).await.path_and_query,
            "/v1/feelings/longing/verses?cursor=eyJhZnRlciI6NjB9"
        );
    }
}
