use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

use super::results::{Kind, Subject, link_at, link_poets_at};
use super::slugs::{FOUR_LETTER_PATTERN, is_poem_slug};
use super::{Catalog, Query, push, shaped};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ListPoetsInput {
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The `nextCursor` or `previousCursor` of an earlier result, for the page after or before it. Send the same filters with it."
    )]
    pub cursor: Option<String>,
    #[serde(default)]
    #[schemars(with = "String", description = "An era slug to filter by.")]
    pub era: Option<String>,
    #[serde(default)]
    #[schemars(with = "String", description = "Part of the poet's name, in Arabic.")]
    pub query: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct PoetInput {
    #[schemars(
        description = "The poet's four-letter slug, such as Abcd.",
        regex(pattern = FOUR_LETTER_PATTERN)
    )]
    pub slug: String,
}

pub fn shape_poet_list(response: &mut Value) {
    link_poets_at(response, "/data");
}

pub fn shape_poet(response: &mut Value) {
    link_at(response, "/data", Kind::Poet);
}

#[tool_router(router = poets_router, vis = "pub(super)")]
impl Catalog {
    #[tool(
        name = "list_poets",
        description = "List poets in Qafiyah's catalog, optionally by era slug or by part of the name in Arabic. Get valid era slugs from list_terms first. Give each poet's url.",
        annotations(title = "List poets", read_only_hint = true)
    )]
    pub(super) async fn list_poets(
        &self,
        Parameters(input): Parameters<ListPoetsInput>,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let mut query = Query::new();
        push(&mut query, "cursor", input.cursor);
        push(&mut query, "era", input.era);
        push(&mut query, "query", input.query);
        Ok(self
            .run(
                Tool::ListPoets,
                Subject::Catalog,
                &parts,
                &["poets"],
                &query,
                |body| shaped(body, shape_poet_list),
            )
            .await)
    }

    #[tool(
        name = "get_poet",
        description = "Get one poet of Qafiyah's catalog by the four-letter slug: name, era, biography, and poem count. Get valid slugs from list_poets or search first. Give the poet's url.",
        annotations(title = "Get poet", read_only_hint = true)
    )]
    pub(super) async fn get_poet(
        &self,
        Parameters(input): Parameters<PoetInput>,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        if !is_poem_slug(&input.slug) {
            return Ok(self.refuse(Tool::GetPoet, &input.slug, Subject::Poet));
        }
        Ok(self
            .run(
                Tool::GetPoet,
                Subject::Poet,
                &parts,
                &["poets", &input.slug],
                &Query::new(),
                |body| shaped(body, shape_poet),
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
    async fn the_poet_tools_call_their_paths_and_link_each_poet() {
        let list = serving(json!({ "data": [{ "slug": "Wxyz" }] })).await;
        let input = ListPoetsInput {
            cursor: None,
            era: Some("abbasi".into()),
            query: Some("x".into()),
        };
        let result = catalog(&list)
            .list_poets(Parameters(input), parts())
            .await
            .expect("a result");
        assert_eq!(
            body(&result)["data"][0]["url"],
            "https://qafiyah.com/poets/Wxyz"
        );
        assert_eq!(
            only_request(&list).await.path_and_query,
            "/v1/poets?era=abbasi&query=x"
        );

        let one = serving(json!({ "data": { "slug": "Wxyz" } })).await;
        let result = catalog(&one)
            .get_poet(
                Parameters(PoetInput {
                    slug: "Wxyz".into(),
                }),
                parts(),
            )
            .await
            .expect("a result");
        assert_eq!(
            body(&result)["data"]["url"],
            "https://qafiyah.com/poets/Wxyz"
        );
        assert_eq!(only_request(&one).await.path_and_query, "/v1/poets/Wxyz");
    }
}
