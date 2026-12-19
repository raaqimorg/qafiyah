use std::sync::Arc;

use serde_json::Value;

use crate::api::ApiFailure;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Page {
    Poem,
    Poet,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SiteUrl(Arc<str>);

const SITE_LANGUAGE: &str = "ar";

fn is_language_tag(text: &str) -> bool {
    !text.is_empty()
        && text.len() <= 11
        && text
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

impl SiteUrl {
    pub fn new(base: &str) -> Self {
        Self(Arc::from(base.trim_end_matches('/')))
    }

    pub fn in_language(&self, language: Option<&str>) -> Self {
        match language {
            Some(language) if language != SITE_LANGUAGE && is_language_tag(language) => {
                Self(Arc::from(format!("{}/{language}", self.0)))
            }
            _ => self.clone(),
        }
    }

    pub fn page(&self, page: Page, slug: &str) -> String {
        let folder = match page {
            Page::Poem => "poems",
            Page::Poet => "poets",
        };
        format!("{}/{folder}/{slug}", self.0)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Subject {
    Poem,
    Poet,
    Term,
    Feeling,
}

impl Subject {
    fn noun(self) -> &'static str {
        match self {
            Self::Poem => "poem",
            Self::Poet => "poet",
            Self::Term => "term",
            Self::Feeling => "feeling",
        }
    }

    fn slug_sources(self) -> &'static str {
        match self {
            Self::Poem => "Get valid slugs from search, list_poems, or get_random_poem.",
            Self::Poet => "Get valid slugs from list_poets or search.",
            Self::Term => "Get valid slugs from list_terms.",
            Self::Feeling => "Get valid slugs from list_feelings.",
        }
    }
}

pub fn add_url(object: &mut Value, site: &SiteUrl, page: Page) {
    let Some(map) = object.as_object_mut() else {
        return;
    };
    let Some(slug) = map.get("slug").and_then(Value::as_str) else {
        return;
    };
    let url = site.page(page, slug);
    map.insert("url".into(), Value::String(url));
}

pub(super) fn add_url_at(response: &mut Value, pointer: &str, site: &SiteUrl, page: Page) {
    if let Some(object) = response.pointer_mut(pointer) {
        add_url(object, site, page);
    }
}

pub(super) fn each_at<'a>(
    response: &'a mut Value,
    pointer: &str,
) -> impl Iterator<Item = &'a mut Value> {
    response
        .pointer_mut(pointer)
        .and_then(Value::as_array_mut)
        .into_iter()
        .flatten()
}

pub(super) fn add_urls_to_poems(response: &mut Value, pointer: &str, site: &SiteUrl) {
    for poem in each_at(response, pointer) {
        add_url(poem, site, Page::Poem);
        add_url_at(poem, "/poet", site, Page::Poet);
    }
}

pub(super) fn add_urls_to_poets(response: &mut Value, pointer: &str, site: &SiteUrl) {
    for poet in each_at(response, pointer) {
        add_url(poet, site, Page::Poet);
    }
}

pub fn failure_text(failure: &ApiFailure, subject: Option<Subject>) -> String {
    match failure {
        ApiFailure::RateLimited {
            retry_after: Some(1),
        } => "Qafiyah's request limit is reached. Try again in 1 second.".into(),
        ApiFailure::RateLimited {
            retry_after: Some(seconds),
        } => format!("Qafiyah's request limit is reached. Try again in {seconds} seconds."),
        ApiFailure::RateLimited { retry_after: None } => {
            "Qafiyah's request limit is reached. Try again later.".into()
        }
        ApiFailure::BadRequest(Some(detail)) => {
            format!("The Qafiyah API refused a parameter: {detail}")
        }
        ApiFailure::BadRequest(None) => "The Qafiyah API refused a parameter.".into(),
        ApiFailure::NotFound => match subject {
            Some(subject) => format!(
                "No {} has that slug. {}",
                subject.noun(),
                subject.slug_sources()
            ),
            None => "No poem, poet, or term has that slug. Get valid slugs from list_terms, list_poets, or search.".into(),
        },
        ApiFailure::Unavailable | ApiFailure::BadResponse => {
            "The Qafiyah catalog is unavailable for the moment. Try again shortly.".into()
        }
    }
}

pub fn bad_slug_text(slug: &str, subject: Subject) -> String {
    let rule = match subject {
        Subject::Poem | Subject::Poet => "A poem or poet slug is four letters, such as Abcd.",
        Subject::Term | Subject::Feeling => {
            "A term slug is lowercase letters and hyphens, such as altawil. A feeling slug is the same, such as alhuzn."
        }
    };
    format!(
        "\"{slug}\" is not a valid {} slug. {rule} {}",
        subject.noun(),
        subject.slug_sources()
    )
}

pub fn former_slug_json(slug: &str, url: &str, tool: &str) -> Value {
    serde_json::json!({
        "isFormerSlug": true,
        "slug": slug,
        "url": url,
        "note": format!("The slug you sent is a former slug. Call {tool} again with the kept slug {slug}."),
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::api::ApiFailure;

    #[test]
    fn a_url_is_the_website_page_of_the_slug() {
        let site = SiteUrl::new("https://qafiyah.com/");
        assert_eq!(
            site.page(Page::Poem, "Abcd"),
            "https://qafiyah.com/poems/Abcd"
        );
        assert_eq!(
            site.page(Page::Poet, "Wxyz"),
            "https://qafiyah.com/poets/Wxyz"
        );
    }

    #[test]
    fn an_answer_in_another_language_links_that_language_s_pages() {
        let site = SiteUrl::new("https://qafiyah.com");
        assert_eq!(
            site.in_language(Some("en")).page(Page::Poet, "Wxyz"),
            "https://qafiyah.com/en/poets/Wxyz"
        );
        for language in [None, Some("ar"), Some("EN"), Some("../x")] {
            assert_eq!(
                site.in_language(language).page(Page::Poem, "Abcd"),
                "https://qafiyah.com/poems/Abcd",
                "{language:?}"
            );
        }
    }

    #[test]
    fn an_item_without_a_slug_gets_no_url() {
        let site = SiteUrl::new("https://qafiyah.com");
        let mut item = json!({ "title": "x" });
        add_url(&mut item, &site, Page::Poem);
        assert_eq!(item, json!({ "title": "x" }));
        let mut number = json!({ "slug": 7 });
        add_url(&mut number, &site, Page::Poem);
        assert_eq!(number, json!({ "slug": 7 }));
    }

    #[test]
    fn a_refusal_says_when_to_try_again_and_blames_no_ip_address() {
        let refusal = |retry_after| failure_text(&ApiFailure::RateLimited { retry_after }, None);
        let later = refusal(None);
        assert!(!later.chars().any(|c| c.is_ascii_digit()), "{later}");
        assert!(refusal(Some(30)).ends_with("in 30 seconds."));
        assert!(refusal(Some(1)).ends_with("in 1 second."));
        for text in [later, refusal(Some(30)), refusal(Some(1))] {
            assert!(!text.contains("address"), "{text}");
        }
    }

    #[test]
    fn a_missing_slug_names_the_tools_that_give_its_kind_of_slug() {
        for (subject, tools, others) in [
            (
                Subject::Poem,
                &["search", "list_poems", "get_random_poem"][..],
                &["list_terms", "list_feelings"][..],
            ),
            (
                Subject::Poet,
                &["list_poets", "search"],
                &["list_terms", "list_feelings"],
            ),
            (
                Subject::Feeling,
                &["list_feelings"],
                &["list_terms", "list_poets", "search"],
            ),
        ] {
            let text = failure_text(&ApiFailure::NotFound, Some(subject));
            assert!(text.contains(subject.noun()), "{text}");
            for tool in tools {
                assert!(text.contains(tool), "{text}");
            }
            for tool in others {
                assert!(!text.contains(tool), "{text}");
            }
        }
    }

    #[test]
    fn a_bad_feeling_slug_points_to_list_feelings() {
        let text = bad_slug_text("A/b", Subject::Feeling);
        assert!(text.contains("list_feelings"), "{text}");
        assert!(!text.contains("list_terms"), "{text}");
    }

    #[test]
    fn a_bad_request_carries_the_detail_when_there_is_one() {
        let text = failure_text(
            &ApiFailure::BadRequest(Some(
                "must be the `nextCursor` or `previousCursor` value of a page of this list".into(),
            )),
            None,
        );
        assert!(
            text.contains(
                "must be the `nextCursor` or `previousCursor` value of a page of this list"
            ),
            "{text}"
        );
    }
}
