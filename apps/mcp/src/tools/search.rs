use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

use super::results::{Subject, link_poems_at, link_poets_at};
use super::{Catalog, Query, push, push_all, shaped};
use crate::observability::metrics::Tool;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "lowercase")]
pub enum SearchSection {
    Poems,
    Poets,
}

impl SearchSection {
    fn wire(&self) -> &'static str {
        match self {
            Self::Poems => "poems",
            Self::Poets => "poets",
        }
    }
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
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
    #[schemars(description = "Poet slugs to filter by.")]
    pub poet: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Era slugs to filter by.")]
    pub era: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Meter slugs to filter by.")]
    pub meter: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Rhyme slugs to filter by.")]
    pub rhyme: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Theme slugs to filter by.")]
    pub theme: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Poem type slugs to filter by.")]
    pub poem_type: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Collection slugs to filter by.")]
    pub collection: Vec<String>,
    #[serde(default)]
    #[schemars(
        with = "bool",
        description = "Match the exact words, not related forms."
    )]
    pub exact: Option<bool>,
}

pub fn shape_search(response: &mut Value) {
    link_poems_at(response, "/poems/data");
    link_poets_at(response, "/poets/data");
}

#[tool_router(router = search_router, vis = "pub(super)")]
impl Catalog {
    #[tool(
        name = "search",
        description = "Search Qafiyah's catalog of Arabic poetry for poems and poets, in Arabic, with optional filters by slug. Get valid filter slugs from list_terms or list_poets first. Quote verses exactly as the result gives them, and give each poem's and poet's url.",
        annotations(title = "Search poems and poets", read_only_hint = true)
    )]
    pub(super) async fn search(
        &self,
        Parameters(input): Parameters<SearchInput>,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let mut query = Query::new();
        push(&mut query, "query", input.query);
        for section in &input.sections {
            query.push(("sections", section.wire().to_string()));
        }
        push(&mut query, "poemsCursor", input.poems_cursor);
        push(&mut query, "poetsCursor", input.poets_cursor);
        push_all(&mut query, "poet", &input.poet);
        push_all(&mut query, "era", &input.era);
        push_all(&mut query, "meter", &input.meter);
        push_all(&mut query, "rhyme", &input.rhyme);
        push_all(&mut query, "theme", &input.theme);
        push_all(&mut query, "poemType", &input.poem_type);
        push_all(&mut query, "collection", &input.collection);
        push(
            &mut query,
            "exact",
            input.exact.map(|exact| exact.to_string()),
        );
        Ok(self
            .run(
                Tool::Search,
                Subject::Catalog,
                &parts,
                &["search"],
                &query,
                |body| shaped(body, shape_search),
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
            poet: vec![],
            era: vec!["jahili".into()],
            meter: vec![],
            rhyme: vec![],
            theme: vec![],
            poem_type: vec![],
            collection: vec![],
            exact: Some(true),
        };
        let result = catalog(&fake)
            .search(Parameters(input), parts())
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
