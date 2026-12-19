use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

use super::results::{Page, SiteUrl, Subject, add_url_at, add_urls_to_poets};
use super::slugs::{FOUR_LETTER_PATTERN, is_four_letter_slug};
use super::{
    LOCALE_DESCRIPTION, LOCALE_PATTERN, McpServer, QueryParams, add_param, add_repeated_param,
    parse_and_shape,
};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListPoetsInput {
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The `nextCursor` or `previousCursor` of an earlier result, for the page after or before it. Send the same filters with it."
    )]
    pub cursor: Option<String>,
    #[serde(default)]
    #[serde(rename = "era")]
    #[schemars(description = "Era slugs to filter by.")]
    pub eras: Vec<String>,
    #[serde(default)]
    #[schemars(with = "String", description = "Part of the poet's name, in Arabic.")]
    pub query: Option<String>,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = LOCALE_DESCRIPTION,
        regex(pattern = LOCALE_PATTERN)
    )]
    pub locale: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PoetInput {
    #[schemars(
        description = "The poet's four-letter slug, such as Abcd.",
        regex(pattern = FOUR_LETTER_PATTERN)
    )]
    pub slug: String,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = LOCALE_DESCRIPTION,
        regex(pattern = LOCALE_PATTERN)
    )]
    pub locale: Option<String>,
}

pub fn shape_poets(response: &mut Value, site: &SiteUrl) {
    add_urls_to_poets(response, "/data", site);
}

pub fn shape_poet(response: &mut Value, site: &SiteUrl) {
    add_url_at(response, "/data", site, Page::Poet);
}

#[tool_router(router = poets_router, vis = "pub(super)")]
impl McpServer {
    #[tool(
        name = "list_poets",
        description = "List poets in Qafiyah's catalog, optionally by era slugs or by part of the name in Arabic. Get valid era slugs from list_terms first. Give each poet's url.",
        annotations(title = "List poets", read_only_hint = true)
    )]
    pub(super) async fn list_poets(
        &self,
        Parameters(input): Parameters<ListPoetsInput>,
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let mut query_params = QueryParams::new();
        add_param(&mut query_params, "cursor", input.cursor);
        add_repeated_param(&mut query_params, "era", &input.eras);
        add_param(&mut query_params, "query", input.query);
        add_param(&mut query_params, "locale", input.locale);
        Ok(self
            .call_api(
                Tool::ListPoets,
                None,
                &request_parts,
                &["poets"],
                &query_params,
                |body, site| parse_and_shape(body, |value| shape_poets(value, site)),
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
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        if !is_four_letter_slug(&input.slug) {
            return Ok(self.reject_slug(Tool::GetPoet, &input.slug, Subject::Poet));
        }
        let mut query_params = QueryParams::new();
        add_param(&mut query_params, "locale", input.locale);
        Ok(self
            .call_api(
                Tool::GetPoet,
                Some(Subject::Poet),
                &request_parts,
                &["poets", &input.slug],
                &query_params,
                |body, site| parse_and_shape(body, |value| shape_poet(value, site)),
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
    async fn the_poet_tools_call_their_paths_and_link_each_poet() {
        let list = serving(json!({ "data": [{ "slug": "Wxyz" }] })).await;
        let input = ListPoetsInput {
            cursor: None,
            eras: vec!["abbasi".into(), "jahili".into()],
            query: Some("x".into()),
            locale: None,
        };
        let result = server(&list)
            .list_poets(Parameters(input), request_parts())
            .await
            .expect("a result");
        assert_eq!(
            body(&result)["data"][0]["url"],
            "https://qafiyah.com/poets/Wxyz"
        );
        assert_eq!(
            only_request(&list).await.path_and_query,
            "/v1/poets?era=abbasi&era=jahili&query=x"
        );

        let one = serving(json!({ "data": { "slug": "Wxyz" } })).await;
        let result = server(&one)
            .get_poet(
                Parameters(PoetInput {
                    slug: "Wxyz".into(),
                    locale: None,
                }),
                request_parts(),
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
