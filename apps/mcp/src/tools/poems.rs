use axum::http::request::Parts;
use rmcp::handler::server::tool::Extension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{ErrorData, tool, tool_router};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Value, json};

use super::results::{Kind, Subject, add_link, each_at, link, link_at, link_poems_at};
use super::slugs::{FOUR_LETTER_PATTERN, is_poem_slug};
use super::{Catalog, Query, push, push_all, shaped};
use crate::observability::metrics::Tool;

pub const MAX_POEM_CHARS: usize = 7_000;

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ListPoemsInput {
    #[serde(default)]
    #[schemars(
        with = "String",
        description = "The `nextCursor` or `previousCursor` of an earlier result, for the page after or before it. Send the same filters with it."
    )]
    pub cursor: Option<String>,
    #[serde(default)]
    #[schemars(description = "Poet slugs to filter by.")]
    pub poet: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Era slugs to filter by.")]
    pub era: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Theme slugs to filter by.")]
    pub theme: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Meter slugs to filter by.")]
    pub meter: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Rhyme slugs to filter by.")]
    pub rhyme: Vec<String>,
    #[serde(default)]
    #[schemars(description = "Collection slugs to filter by.")]
    pub collection: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct PoemInput {
    #[schemars(
        description = "The poem's four-letter slug, such as Abcd.",
        regex(pattern = FOUR_LETTER_PATTERN)
    )]
    pub slug: String,
}

pub fn shape_poem_list(response: &mut Value) {
    link_poems_at(response, "/data");
}

pub fn shape_poem(response: &mut Value, max_chars: usize) {
    if let Some(data) = response.get_mut("data").and_then(Value::as_object_mut) {
        data.remove("keywords");
    }
    link_at(response, "/data", Kind::Poem);
    link_at(response, "/data/poet", Kind::Poet);
    for pointer in ["/data/nextPoem", "/data/previousPoem", "/data/variantOf"] {
        link_at(response, pointer, Kind::Poem);
    }
    for variant in each_at(response, "/data/variants") {
        add_link(variant, Kind::Poem);
    }
    link_poems_at(response, "/data/relatedPoems");
    cap_poem(response, max_chars);
}

fn verse_chars(verse: &Value) -> usize {
    verse
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(|part| part.chars().count())
        .fold(0, usize::saturating_add)
}

pub fn cap_poem(response: &mut Value, max_chars: usize) {
    let Some(data) = response.get_mut("data").and_then(Value::as_object_mut) else {
        return;
    };
    let Some(verses) = data.get("verses").and_then(Value::as_array) else {
        return;
    };
    let mut used: usize = 0;
    let shown = verses
        .iter()
        .take_while(|verse| {
            used = used.saturating_add(verse_chars(verse));
            used <= max_chars
        })
        .count();
    if shown == verses.len() {
        return;
    }
    let kept: Vec<Value> = verses.iter().take(shown).cloned().collect();
    let total = data
        .get("verseCount")
        .and_then(Value::as_u64)
        .map_or_else(|| verses.len().to_string(), |count| count.to_string());
    let url = data
        .get("slug")
        .and_then(Value::as_str)
        .map(|slug| link(Kind::Poem, slug));
    let note = match url {
        Some(url) => format!(
            "This result shows {shown} of {total} verses, to stay within the size that assistants accept. The whole poem is at {url}."
        ),
        None => format!(
            "This result shows {shown} of {total} verses, to stay within the size that assistants accept."
        ),
    };
    data.insert("verses".into(), Value::Array(kept));
    data.insert("versesShown".into(), Value::from(shown));
    data.insert("note".into(), Value::String(note));
}

#[tool_router(router = poems_router, vis = "pub(super)")]
impl Catalog {
    #[tool(
        name = "list_poems",
        description = "List poems in Qafiyah's catalog, filtered by poet, era, theme, meter, rhyme, or collection slugs. Get valid slugs from list_terms, list_poets, or search first. Give each poem's url.",
        annotations(title = "List poems", read_only_hint = true)
    )]
    pub(super) async fn list_poems(
        &self,
        Parameters(input): Parameters<ListPoemsInput>,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let mut query = Query::new();
        push(&mut query, "cursor", input.cursor);
        push_all(&mut query, "poet", &input.poet);
        push_all(&mut query, "era", &input.era);
        push_all(&mut query, "theme", &input.theme);
        push_all(&mut query, "meter", &input.meter);
        push_all(&mut query, "rhyme", &input.rhyme);
        push_all(&mut query, "collection", &input.collection);
        Ok(self
            .run(
                Tool::ListPoems,
                Subject::Catalog,
                &parts,
                &["poems"],
                &query,
                |body| shaped(body, shape_poem_list),
            )
            .await)
    }

    #[tool(
        name = "get_poem",
        description = "Get one poem of Qafiyah's catalog by its four-letter slug, with its verses, poet, era, meter, rhyme, and theme. Get valid slugs from search, list_poems, or random_poem first. Quote verses exactly as the result gives them, and give the poem's url.",
        annotations(title = "Get poem", read_only_hint = true)
    )]
    pub(super) async fn get_poem(
        &self,
        Parameters(input): Parameters<PoemInput>,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        if !is_poem_slug(&input.slug) {
            return Ok(self.refuse(Tool::GetPoem, &input.slug, Subject::Poem));
        }
        let max_chars = self.max_poem_chars;
        Ok(self
            .run(
                Tool::GetPoem,
                Subject::Poem,
                &parts,
                &["poems", &input.slug],
                &Query::new(),
                |body| shaped(body, |value| shape_poem(value, max_chars)),
            )
            .await)
    }

    #[tool(
        name = "random_poem",
        description = "Pick a random poem from Qafiyah's catalog. It answers the poem's slug and url: call get_poem with the slug for its verses, and quote them exactly.",
        annotations(title = "Random poem", read_only_hint = true)
    )]
    pub(super) async fn random_poem(
        &self,
        Extension(parts): Extension<Parts>,
    ) -> Result<CallToolResult, ErrorData> {
        let query: Query = vec![("option", "slug".to_string())];
        Ok(self
            .run(
                Tool::RandomPoem,
                Subject::Poem,
                &parts,
                &["poems", "random"],
                &query,
                |body| {
                    let slug = body.trim();
                    is_poem_slug(slug)
                        .then(|| json!({ "slug": slug, "url": link(Kind::Poem, slug) }))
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
    use crate::test_support::{FakeApi, body, catalog, only_request, parts, serving};

    #[tokio::test]
    async fn list_poems_calls_the_poems_path_and_links_each_poem_and_poet() {
        let fake =
            serving(json!({ "data": [{ "slug": "Abcd", "poet": { "slug": "Wxyz" } }] })).await;
        let input = ListPoemsInput {
            cursor: Some("eyJhZnRlciI6MTI2NH0".into()),
            poet: vec![],
            era: vec!["jahili".into(), "abbasi".into()],
            theme: vec![],
            meter: vec![],
            rhyme: vec![],
            collection: vec![],
        };
        let result = catalog(&fake)
            .list_poems(Parameters(input), parts())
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
            "/v1/poems?cursor=eyJhZnRlciI6MTI2NH0&era=jahili&era=abbasi"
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
        let result = catalog(&fake)
            .get_poem(
                Parameters(PoemInput {
                    slug: "Abcd".into(),
                }),
                parts(),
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
    async fn random_poem_answers_a_slug_and_its_link() {
        let fake = FakeApi::serving(StatusCode::OK, &[], "Abcd").await;
        let result = catalog(&fake).random_poem(parts()).await.expect("a result");
        assert_eq!(
            body(&result),
            json!({ "slug": "Abcd", "url": "https://qafiyah.com/poems/Abcd" })
        );
        assert_eq!(
            only_request(&fake).await.path_and_query,
            "/v1/poems/random?option=slug"
        );
    }

    fn poem(max_chars: usize) -> Value {
        let mut response = json!({ "data": {
            "slug": "Abcd",
            "verseCount": 3,
            "verses": [["aaaa", "bbbb"], ["cccc", "dddd"], ["eeee", "ffff"]],
        }});
        cap_poem(&mut response, max_chars);
        response
    }

    #[test]
    fn a_long_poem_keeps_whole_verses_under_the_cap_and_says_so() {
        let response = poem(16);
        assert_eq!(
            response["data"]["verses"],
            json!([["aaaa", "bbbb"], ["cccc", "dddd"]])
        );
        assert_eq!(response["data"]["versesShown"], 2);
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
        shape_poem(&mut response, 1_000);
        assert!(response["data"].get("keywords").is_none());
        assert_eq!(response["data"]["verses"], json!([["a", "b"]]));
    }

    #[test]
    fn a_short_poem_is_left_as_it_is() {
        let response = poem(1000);
        assert_eq!(response["data"]["verses"].as_array().map(Vec::len), Some(3));
        assert!(response["data"].get("versesShown").is_none());
        assert!(response["data"].get("note").is_none());
    }

    #[test]
    fn a_first_verse_over_the_cap_leaves_no_verses() {
        let response = poem(3);
        assert_eq!(response["data"]["verses"], json!([]));
        assert_eq!(response["data"]["versesShown"], 0);
        assert!(response["data"]["note"].is_string());
    }
}
