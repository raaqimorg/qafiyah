use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::http::pagination::{Cursor, CursorKey, PageCursor};
use crate::js;
use crate::poets::service::POETS_PER_PAGE;
use crate::search::types::PoetKind;
use crate::taxonomies::types::Term;
use crate::translations::types::NameTranslation;

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Poet {
    /// The poet's name in Arabic.
    #[schema(example = "زهير بن أبي سلمى")]
    pub name: String,
    /// The poet's four-letter, case-sensitive slug, for `GET /poets/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// Another name the poet is known by, such as the kunya أبو الطيب for المتنبي. Left out when there is none.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub nickname: Option<String>,
    /// A short biography in Arabic. Left out when there is none.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false)]
    pub biography: Option<String>,
    /// The poet's era.
    pub era: Term,
    /// Number of the poet's poems, primary poems only.
    #[schema(example = 104)]
    pub poem_count: i32,
    /// Whether the poet has an avatar image, served at `https://cdn.qafiyah.com/poets/{slug}/avatar.webp`.
    #[schema(example = true)]
    pub has_avatar: bool,
    /// Present only when the text is a translation: the language and the Arabic original.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<NameTranslation>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoetSitemapEntry {
    /// The poet's four-letter, case-sensitive slug, for `GET /poets/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// Whether the poet has an avatar image, served at `https://cdn.qafiyah.com/poets/{slug}/avatar.webp`.
    #[schema(example = true)]
    pub has_avatar: bool,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoetRef {
    /// The poet's name in Arabic.
    #[schema(example = "زهير بن أبي سلمى")]
    pub name: String,
    /// The poet's four-letter, case-sensitive slug, for `GET /poets/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// Whether the poet has an avatar image, served at `https://cdn.qafiyah.com/poets/{slug}/avatar.webp`.
    #[schema(example = true)]
    pub has_avatar: bool,
    /// Whether the poet stands for an unknown author, such as غير معروف or مجهول (عباسي), rather than a named person.
    #[schema(example = false)]
    pub is_anonymous: bool,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoetSummary {
    /// The poet's name in Arabic.
    #[schema(example = "زهير بن أبي سلمى")]
    pub name: String,
    /// The poet's four-letter, case-sensitive slug, for `GET /poets/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// Number of the poet's poems, primary poems only.
    #[schema(example = 104)]
    pub poem_count: i64,
}

#[derive(Serialize, ToSchema)]
pub struct PoetSearchResult {
    /// Always `poet`.
    #[serde(rename = "type")]
    #[schema(value_type = PoetKind)]
    pub kind: &'static str,
    /// The poet's name in Arabic.
    #[schema(example = "زهير بن أبي سلمى")]
    pub name: String,
    /// The poet's four-letter, case-sensitive slug, for `GET /poets/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// The poet's era.
    pub era: Term,
    /// The raw search score, higher first, comparable only within the poets section of one response. 0 when browsing (no `q`).
    #[serde(serialize_with = "js::serialize_number")]
    #[schema(example = 341.06555)]
    pub relevance: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PoetCursorKey {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub score: Option<f64>,
    pub poem_count: i64,
    pub name_sort: String,
    pub id: i32,
}

impl CursorKey for PoetCursorKey {
    type Wire = Self;

    fn into_wire(self) -> Self {
        self
    }

    fn from_wire(wire: Self) -> Self {
        wire
    }
}

pub type PoetCursor = PageCursor<PoetCursorKey>;

#[derive(Debug, Clone, PartialEq)]
pub struct PoetListParams {
    pub query: String,
    pub eras: Vec<String>,
    pub cursor: Option<Cursor<PoetCursorKey>>,
    pub page_size: u32,
    pub english: bool,
}

impl Default for PoetListParams {
    fn default() -> Self {
        Self {
            query: String::new(),
            eras: Vec::new(),
            cursor: None,
            page_size: POETS_PER_PAGE,
            english: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::PoetRef;

    #[test]
    fn serializes_the_four_fields_the_contract_names() {
        let json = serde_json::to_value(PoetRef {
            name: "المتنبي".into(),
            slug: "yoFB".into(),
            has_avatar: true,
            is_anonymous: false,
        })
        .expect("serializable");
        assert_eq!(json["name"], "المتنبي");
        assert_eq!(json["slug"], "yoFB");
        assert_eq!(json["hasAvatar"], true);
        assert_eq!(json["isAnonymous"], false);
        assert_eq!(json.as_object().expect("object").len(), 4);
    }
}
