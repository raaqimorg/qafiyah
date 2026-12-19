use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

use super::results::{SiteUrl, add_urls_to_poems, add_urls_to_poets};
use super::{
    LOCALE_DESCRIPTION, LOCALE_PATTERN, McpServer, QueryParams, add_param, add_repeated_param,
    parse_and_shape,
};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub enum SearchSection {
    Poems,
    Poets,
}

impl SearchSection {
    fn as_query_value(&self) -> &'static str {
        match self {
            Self::Poems => "poems",
            Self::Poets => "poets",
        }
    }
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SearchInput {
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The search text, in Arabic. Leave it out to browse with filters only."
    )]
    pub query: Option<String>,
    #[serde(default)]
    #[schemars(description = "Which sections to search: poems, poets, or both.")]
    pub sections: Vec<SearchSection>,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The `nextCursor` or `previousCursor` of an earlier poems section, for the page after or before it. Send the same search with it."
    )]
    pub poems_cursor: Option<String>,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The `nextCursor` or `previousCursor` of an earlier poets section, for the page after or before it. Send the same search with it."
    )]
    pub poets_cursor: Option<String>,
    #[serde(default)]
    #[serde(rename = "poet")]
    #[schemars(description = "Poet slugs to filter by.")]
    pub poets: Vec<String>,
    #[serde(default)]
    #[serde(rename = "era")]
    #[schemars(description = "Era slugs to filter by.")]
    pub eras: Vec<String>,
    #[serde(default)]
    #[serde(rename = "meter")]
    #[schemars(description = "Meter slugs to filter by.")]
    pub meters: Vec<String>,
    #[serde(default)]
    #[serde(rename = "rhyme")]
    #[schemars(description = "Rhyme slugs to filter by.")]
    pub rhymes: Vec<String>,
    #[serde(default)]
    #[serde(rename = "theme")]
    #[schemars(description = "Theme slugs to filter by.")]
    pub themes: Vec<String>,
    #[serde(default)]
    #[serde(rename = "poemType")]
    #[schemars(description = "Poem type slugs to filter by.")]
    pub poem_types: Vec<String>,
    #[serde(default)]
    #[serde(rename = "collection")]
    #[schemars(description = "Collection slugs to filter by.")]
    pub collections: Vec<String>,
    #[serde(default)]
    #[schemars(
        with = "bool",
        description = "Match the exact words, not related forms."
    )]
    pub exact: Option<bool>,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = LOCALE_DESCRIPTION,
        regex(pattern = LOCALE_PATTERN)
    )]
    pub locale: Option<String>,
}

pub fn shape_search(response: &mut Value, site: &SiteUrl) {
    add_urls_to_poems(response, "/poems/data", site);
    add_urls_to_poets(response, "/poets/data", site);
}

#[tool_router(router = search_router, vis = "pub(super)")]
impl McpServer {
    #[tool(
        name = "search",
        description = "Search Qafiyah's catalog of Arabic poetry for poems and poets, in Arabic, with optional filters by slug. Get valid filter slugs from list_terms or list_poets first. Quote verses exactly as the result gives them, and give each poem's and poet's url.",
        annotations(title = "Search poems and poets", read_only_hint = true)
    )]
    pub(super) async fn search(
        &self,
        Parameters(input): Parameters<SearchInput>,
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let mut query_params = QueryParams::new();
        add_param(&mut query_params, "query", input.query);
        for section in &input.sections {
            query_params.push(("sections", section.as_query_value().to_string()));
        }
        add_param(&mut query_params, "poemsCursor", input.poems_cursor);
        add_param(&mut query_params, "poetsCursor", input.poets_cursor);
        add_repeated_param(&mut query_params, "poet", &input.poets);
        add_repeated_param(&mut query_params, "era", &input.eras);
        add_repeated_param(&mut query_params, "meter", &input.meters);
        add_repeated_param(&mut query_params, "rhyme", &input.rhymes);
        add_repeated_param(&mut query_params, "theme", &input.themes);
        add_repeated_param(&mut query_params, "poemType", &input.poem_types);
        add_repeated_param(&mut query_params, "collection", &input.collections);
        add_param(
            &mut query_params,
            "exact",
            input.exact.map(|exact| exact.to_string()),
        );
        add_param(&mut query_params, "locale", input.locale);
        Ok(self
            .call_api(
                Tool::Search,
                None,
                &request_parts,
                &["search"],
                &query_params,
                |body, site| parse_and_shape(body, |value| shape_search(value, site)),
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
    async fn search_calls_the_search_path_and_links_poems_and_poets() {
        let fake = serving(json!({
            "query": "سلام",
            "poems": { "data": [{ "slug": "Abcd", "poet": { "slug": "Wxyz" } }] },
            "poets": { "data": [{ "slug": "Wxyz" }] },
        }))
        .await;
        let input = SearchInput {
            query: Some("سلام".into()),
            sections: vec![SearchSection::Poems, SearchSection::Poets],
            poems_cursor: Some("eyJvZmZzZXQiOjIwfQ".into()),
            poets_cursor: None,
            poets: vec![],
            eras: vec!["jahili".into()],
            meters: vec![],
            rhymes: vec![],
            themes: vec![],
            poem_types: vec![],
            collections: vec![],
            exact: Some(true),
            locale: None,
        };
        let result = server(&fake)
            .search(Parameters(input), request_parts())
            .await
            .expect("a result");
        let value = body(&result);
        assert_eq!(
            value["poems"]["data"][0]["url"],
            "https://qafiyah.com/poems/Abcd"
        );
        assert_eq!(
            value["poems"]["data"][0]["poet"]["url"],
            "https://qafiyah.com/poets/Wxyz"
        );
        assert_eq!(
            value["poets"]["data"][0]["url"],
            "https://qafiyah.com/poets/Wxyz"
        );
        let request = only_request(&fake).await;
        let (path, query) = request
            .path_and_query
            .split_once('?')
            .expect("a query string");
        assert_eq!(path, "/v1/search");
        let pairs: Vec<(String, String)> = url::form_urlencoded::parse(query.as_bytes())
            .map(|(name, value)| (name.into_owned(), value.into_owned()))
            .collect();
        let expected: Vec<(String, String)> = [
            ("query", "سلام"),
            ("sections", "poems"),
            ("sections", "poets"),
            ("poemsCursor", "eyJvZmZzZXQiOjIwfQ"),
            ("era", "jahili"),
            ("exact", "true"),
        ]
        .iter()
        .map(|(name, value)| ((*name).to_string(), (*value).to_string()))
        .collect();
        assert_eq!(pairs, expected);
    }
}
