use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

use super::results::{Page, SiteUrl, Subject, add_url_at, each_at};
use super::slugs::{TRANSLITERATED_SLUG_PATTERN, is_transliterated_slug};
use super::{
    LOCALE_DESCRIPTION, LOCALE_PATTERN, McpServer, QueryParams, add_param, parse_and_shape,
};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListFeelingVersesInput {
    #[schemars(
        description = "The feeling's slug, from list_feelings.",
        regex(pattern = TRANSLITERATED_SLUG_PATTERN)
    )]
    pub slug: String,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The `nextCursor` or `previousCursor` of an earlier result, for the page after or before it."
    )]
    pub cursor: Option<String>,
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
pub struct ListFeelingsInput {
    #[serde(default)]
    #[schemars(
        with = "String",
        description = LOCALE_DESCRIPTION,
        regex(pattern = LOCALE_PATTERN)
    )]
    pub locale: Option<String>,
}

pub fn shape_feeling_verses(response: &mut Value, site: &SiteUrl) {
    for verse in each_at(response, "/data") {
        add_url_at(verse, "/poem", site, Page::Poem);
        add_url_at(verse, "/poet", site, Page::Poet);
    }
}

#[tool_router(router = feelings_router, vis = "pub(super)")]
impl McpServer {
    #[tool(
        name = "list_feelings",
        description = "List the feelings of the Feelings Wheel that verses express, with each feeling's slug and verse count. Use a slug with list_feeling_verses.",
        annotations(title = "List feelings", read_only_hint = true)
    )]
    pub(super) async fn list_feelings(
        &self,
        Parameters(input): Parameters<ListFeelingsInput>,
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let mut query_params = QueryParams::new();
        add_param(&mut query_params, "locale", input.locale);
        Ok(self
            .call_api(
                Tool::ListFeelings,
                Some(Subject::Feeling),
                &request_parts,
                &["feelings"],
                &query_params,
                |body, _| serde_json::from_str(body).ok(),
            )
            .await)
    }

    #[tool(
        name = "list_feeling_verses",
        description = "List verses of Qafiyah's catalog that express one feeling, by the feeling's slug. Get valid slugs from list_feelings first. Quote verses exactly as the result gives them, and give each poem's url.",
        annotations(title = "List feeling verses", read_only_hint = true)
    )]
    pub(super) async fn list_feeling_verses(
        &self,
        Parameters(input): Parameters<ListFeelingVersesInput>,
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        if !is_transliterated_slug(&input.slug) {
            return Ok(self.reject_slug(Tool::ListFeelingVerses, &input.slug, Subject::Feeling));
        }
        let mut query_params = QueryParams::new();
        add_param(&mut query_params, "cursor", input.cursor);
        add_param(&mut query_params, "locale", input.locale);
        Ok(self
            .call_api(
                Tool::ListFeelingVerses,
                Some(Subject::Feeling),
                &request_parts,
                &["feelings", &input.slug, "verses"],
                &query_params,
                |body, site| parse_and_shape(body, |value| shape_feeling_verses(value, site)),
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
    async fn list_feeling_verses_links_each_poem_and_poet() {
        let fake = serving(json!({ "data": [{
            "poem": { "slug": "Abcd" },
            "poet": { "slug": "Wxyz" },
            "parts": ["a", "b"],
        }]}))
        .await;
        let input = ListFeelingVersesInput {
            slug: "longing".into(),
            cursor: Some("eyJhZnRlciI6NjB9".into()),
            locale: None,
        };
        let result = server(&fake)
            .list_feeling_verses(Parameters(input), request_parts())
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
