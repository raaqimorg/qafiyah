use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Value, json};

use super::results::{Page, SiteUrl, Subject, add_url, add_url_at, add_urls_to_poems, each_at};
use super::slugs::{FOUR_LETTER_PATTERN, is_four_letter_slug};
use super::{
    LOCALE_DESCRIPTION, LOCALE_PATTERN, McpServer, QueryParams, add_param, add_repeated_param,
    parse_and_shape,
};
use crate::observability::metrics::Tool;

pub const MAX_POEM_CHARACTER_COUNT: usize = 7_000;

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListPoemsInput {
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The `nextCursor` or `previousCursor` of an earlier result, for the page after or before it. Send the same filters with it."
    )]
    pub cursor: Option<String>,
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
    #[serde(rename = "collection")]
    #[schemars(description = "Collection slugs to filter by.")]
    pub collections: Vec<String>,
    #[serde(default)]
    #[schemars(
        with = "String",
        description = LOCALE_DESCRIPTION,
        regex(pattern = LOCALE_PATTERN)
    )]
    pub locale: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct RandomPoemInput {}

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PoemInput {
    #[schemars(
        description = "The poem's four-letter slug, such as Abcd.",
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

pub fn shape_poems(response: &mut Value, site: &SiteUrl) {
    add_urls_to_poems(response, "/data", site);
}

pub fn shape_poem(response: &mut Value, site: &SiteUrl, max_character_count: usize) {
    if let Some(data) = response.get_mut("data").and_then(Value::as_object_mut) {
        data.remove("keywords");
    }
    add_url_at(response, "/data", site, Page::Poem);
    add_url_at(response, "/data/poet", site, Page::Poet);
    for pointer in ["/data/nextPoem", "/data/previousPoem", "/data/variantOf"] {
        add_url_at(response, pointer, site, Page::Poem);
    }
    for variant in each_at(response, "/data/variants") {
        add_url(variant, site, Page::Poem);
    }
    add_urls_to_poems(response, "/data/relatedPoems", site);
    cap_poem(response, site, max_character_count);
}

fn verse_character_count(verse: &Value) -> usize {
    verse
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(|part| part.chars().count())
        .fold(0, usize::saturating_add)
}

pub fn cap_poem(response: &mut Value, site: &SiteUrl, max_character_count: usize) {
    let Some(data) = response.get_mut("data").and_then(Value::as_object_mut) else {
        return;
    };
    let Some(verses) = data.get("verses").and_then(Value::as_array) else {
        return;
    };
    let mut used_character_count: usize = 0;
    let shown_verse_count = verses
        .iter()
        .take_while(|verse| {
            used_character_count =
                used_character_count.saturating_add(verse_character_count(verse));
            used_character_count <= max_character_count
        })
        .count();
    if shown_verse_count == verses.len() {
        return;
    }
    let kept_verses: Vec<Value> = verses.iter().take(shown_verse_count).cloned().collect();
    let total_verse_count = data
        .get("verseCount")
        .and_then(Value::as_u64)
        .map_or_else(|| verses.len().to_string(), |count| count.to_string());
    let url = data
        .get("slug")
        .and_then(Value::as_str)
        .map(|slug| site.page(Page::Poem, slug));
    let note = match url {
        Some(url) => format!(
            "This result shows {shown_verse_count} of {total_verse_count} verses, to stay within the size that assistants accept. The whole poem is at {url}."
        ),
        None => format!(
            "This result shows {shown_verse_count} of {total_verse_count} verses, to stay within the size that assistants accept."
        ),
    };
    data.insert("verses".into(), Value::Array(kept_verses));
    data.insert("shownVerseCount".into(), Value::from(shown_verse_count));
    data.insert("note".into(), Value::String(note));
}

#[tool_router(router = poems_router, vis = "pub(super)")]
impl McpServer {
    #[tool(
        name = "list_poems",
        description = "List poems in Qafiyah's catalog, filtered by poet, era, theme, meter, rhyme, or collection slugs. Get valid slugs from list_terms, list_poets, or search first. Give each poem's url.",
        annotations(title = "List poems", read_only_hint = true)
    )]
    pub(super) async fn list_poems(
        &self,
        Parameters(input): Parameters<ListPoemsInput>,
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let mut query_params = QueryParams::new();
        add_param(&mut query_params, "cursor", input.cursor);
        add_repeated_param(&mut query_params, "poet", &input.poets);
        add_repeated_param(&mut query_params, "era", &input.eras);
        add_repeated_param(&mut query_params, "meter", &input.meters);
        add_repeated_param(&mut query_params, "rhyme", &input.rhymes);
        add_repeated_param(&mut query_params, "theme", &input.themes);
        add_repeated_param(&mut query_params, "collection", &input.collections);
        add_param(&mut query_params, "locale", input.locale);
        Ok(self
            .call_api(
                Tool::ListPoems,
                None,
                &request_parts,
                &["poems"],
                &query_params,
                |body, site| parse_and_shape(body, |value| shape_poems(value, site)),
            )
            .await)
    }

    #[tool(
        name = "get_poem",
        description = "Get one poem of Qafiyah's catalog by its four-letter slug, with its verses, poet, era, meter, rhyme, theme, poem type, variants, and related poems. Get valid slugs from search, list_poems, or get_random_poem first. Quote verses exactly as the result gives them, and give the poem's url.",
        annotations(title = "Get poem", read_only_hint = true)
    )]
    pub(super) async fn get_poem(
        &self,
        Parameters(input): Parameters<PoemInput>,
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        if !is_four_letter_slug(&input.slug) {
            return Ok(self.reject_slug(Tool::GetPoem, &input.slug, Subject::Poem));
        }
        let mut query_params = QueryParams::new();
        add_param(&mut query_params, "locale", input.locale);
        let max_character_count = self.max_poem_character_count;
        Ok(self
            .call_api(
                Tool::GetPoem,
                Some(Subject::Poem),
                &request_parts,
                &["poems", &input.slug],
                &query_params,
                |body, site| {
                    parse_and_shape(body, |value| shape_poem(value, site, max_character_count))
                },
            )
            .await)
    }

    #[tool(
        name = "get_random_poem",
        description = "Pick a random poem from Qafiyah's catalog. It answers the poem's slug and url: call get_poem with the slug for its verses, and quote them exactly.",
        annotations(title = "Get random poem", read_only_hint = true)
    )]
    pub(super) async fn get_random_poem(
        &self,
        Parameters(RandomPoemInput {}): Parameters<RandomPoemInput>,
        Extension(request_parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let query_params: QueryParams = vec![("option", "slug".to_string())];
        Ok(self
            .call_api(
                Tool::GetRandomPoem,
                Some(Subject::Poem),
                &request_parts,
                &["poems", "random"],
                &query_params,
                |body, site| {
                    let slug = body.trim();
                    is_four_letter_slug(slug)
                        .then(|| json!({ "slug": slug, "url": site.page(Page::Poem, slug) }))
                },
            )
            .await)
    }
}

#[cfg(test)]
mod tests {
    use axum::http::StatusCode;
    use rmcp::handler::server::wrapper::Parameters;
    use serde_json::{Value, json};

    use super::*;
    use crate::config::PRODUCTION_SITE_URL;
    use crate::test_support::{FakeApi, body, only_request, request_parts, server, serving};

    #[tokio::test]
    async fn list_poems_calls_the_poems_path_and_links_each_poem_and_poet() {
        let fake =
            serving(json!({ "data": [{ "slug": "Abcd", "poet": { "slug": "Wxyz" } }] })).await;
        let input = ListPoemsInput {
            cursor: Some("eyJhZnRlciI6MTI2NH0".into()),
            poets: vec![],
            eras: vec!["jahili".into(), "abbasi".into()],
            meters: vec!["altawil".into()],
            rhymes: vec!["alba".into()],
            themes: vec!["alhikma".into()],
            collections: vec![],
            locale: Some("en".into()),
        };
        let result = server(&fake)
            .list_poems(Parameters(input), request_parts())
            .await
            .expect("a result");
        let value = body(&result);
        assert_eq!(value["data"][0]["url"], "https://qafiyah.com/poems/Abcd");
        assert_eq!(
            value["data"][0]["poet"]["url"],
            "https://qafiyah.com/poets/Wxyz"
        );
        assert_eq!(
            only_request(&fake).await.path_and_query,
            "/v1/poems?cursor=eyJhZnRlciI6MTI2NH0&era=jahili&era=abbasi&meter=altawil&rhyme=alba&theme=alhikma&locale=en"
        );
    }

    #[tokio::test]
    async fn get_poem_links_the_poem_and_every_poem_and_poet_it_names() {
        let fake = serving(json!({ "data": {
            "slug": "Abcd",
            "poet": { "slug": "Wxyz" },
            "nextPoem": { "slug": "Bcde" },
            "previousPoem": { "slug": "Cdef" },
            "variantOf": { "slug": "Defg" },
            "variants": [{ "slug": "Efgh" }],
            "relatedPoems": [{ "slug": "Fghi", "poet": { "slug": "Ghij" } }],
            "verseCount": 1,
            "verses": [["a", "b"]],
        }}))
        .await;
        let result = server(&fake)
            .get_poem(
                Parameters(PoemInput {
                    slug: "Abcd".into(),
                    locale: None,
                }),
                request_parts(),
            )
            .await
            .expect("a result");
        let data = body(&result)["data"].clone();
        for (pointer, url) in [
            ("/url", "https://qafiyah.com/poems/Abcd"),
            ("/poet/url", "https://qafiyah.com/poets/Wxyz"),
            ("/nextPoem/url", "https://qafiyah.com/poems/Bcde"),
            ("/previousPoem/url", "https://qafiyah.com/poems/Cdef"),
            ("/variantOf/url", "https://qafiyah.com/poems/Defg"),
            ("/variants/0/url", "https://qafiyah.com/poems/Efgh"),
            ("/relatedPoems/0/url", "https://qafiyah.com/poems/Fghi"),
            ("/relatedPoems/0/poet/url", "https://qafiyah.com/poets/Ghij"),
        ] {
            assert_eq!(data.pointer(pointer), Some(&json!(url)), "{pointer}");
        }
        assert_eq!(only_request(&fake).await.path_and_query, "/v1/poems/Abcd");
    }

    #[tokio::test]
    async fn get_random_poem_answers_a_slug_and_its_url() {
        let fake = FakeApi::serving(StatusCode::OK, &[], "Abcd").await;
        let result = server(&fake)
            .get_random_poem(Parameters(RandomPoemInput {}), request_parts())
            .await
            .expect("a result");
        assert_eq!(
            body(&result),
            json!({ "slug": "Abcd", "url": "https://qafiyah.com/poems/Abcd" })
        );
        assert_eq!(
            only_request(&fake).await.path_and_query,
            "/v1/poems/random?option=slug"
        );
    }

    fn poem(max_character_count: usize) -> Value {
        let mut response = json!({ "data": {
            "slug": "Abcd",
            "verseCount": 3,
            "verses": [["aaaa", "bbbb"], ["cccc", "dddd"], ["eeee", "ffff"]],
        }});
        cap_poem(
            &mut response,
            &SiteUrl::new(PRODUCTION_SITE_URL),
            max_character_count,
        );
        response
    }

    #[test]
    fn a_long_poem_keeps_whole_verses_under_the_cap_and_says_so() {
        let response = poem(16);
        assert_eq!(
            response["data"]["verses"],
            json!([["aaaa", "bbbb"], ["cccc", "dddd"]])
        );
        assert_eq!(response["data"]["shownVerseCount"], 2);
        let note = response["data"]["note"].as_str().expect("a note");
        for part in ["2", "3", "https://qafiyah.com/poems/Abcd"] {
            assert!(note.contains(part), "{note}");
        }
    }

    #[test]
    fn a_poem_result_leaves_out_the_keywords_that_repeat_its_text() {
        let mut response = json!({ "data": {
            "slug": "Abcd",
            "keywords": "every, word, of, the, poem, again",
            "verseCount": 1,
            "verses": [["a", "b"]],
        }});
        shape_poem(&mut response, &SiteUrl::new(PRODUCTION_SITE_URL), 1_000);
        assert!(response["data"].get("keywords").is_none());
        assert_eq!(response["data"]["verses"], json!([["a", "b"]]));
    }

    #[test]
    fn a_short_poem_is_left_as_it_is() {
        let response = poem(1000);
        assert_eq!(response["data"]["verses"].as_array().map(Vec::len), Some(3));
        assert!(response["data"].get("shownVerseCount").is_none());
        assert!(response["data"].get("note").is_none());
    }

    #[test]
    fn a_first_verse_over_the_cap_leaves_no_verses() {
        let response = poem(3);
        assert_eq!(response["data"]["verses"], json!([]));
        assert_eq!(response["data"]["shownVerseCount"], 0);
        assert!(response["data"]["note"].is_string());
    }
}
