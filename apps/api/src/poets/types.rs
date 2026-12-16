use serde::Serialize;
use utoipa::ToSchema;

use crate::http::pagination::PageCursor;
use crate::search::types::PoetPosition;
use crate::taxonomies::types::{EraRef, Term};
use crate::translations::types::NameTranslation;

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoetStats {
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
    pub bio: Option<String>,
    /// The poet's era.
    pub era: EraRef,
    /// Number of the poet's poems, primary readings only.
    #[schema(example = 104)]
    pub poems_count: i32,
    /// Whether the poet has an avatar image, served at `https://cdn.qafiyah.com/poets/{slug}/avatar.webp`.
    #[schema(example = true)]
    pub has_avatar: bool,
    /// Present only when the text is a translation: the language and the Arabic original.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<NameTranslation>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoetSlugEntry {
    /// The poet's four-letter, case-sensitive slug, for `GET /poets/{slug}`.
    #[schema(pattern = "^[a-zA-Z]{4}$", example = "PAKT")]
    pub slug: String,
    /// Whether the poet has an avatar image, served at `https://cdn.qafiyah.com/poets/{slug}/avatar.webp`.
    #[schema(example = true)]
    pub has_avatar: bool,
}

impl From<PoetProfile> for PoetStats {
    fn from(poet: PoetProfile) -> Self {
        PoetStats {
            name: poet.name,
            slug: poet.slug,
            nickname: poet.nickname,
            bio: poet.bio,
            era: poet.era.into(),
            poems_count: poet.poems_count,
            has_avatar: poet.has_avatar,
            translation: None,
        }
    }
}

impl From<PoetSlug> for PoetSlugEntry {
    fn from(poet: PoetSlug) -> Self {
        PoetSlugEntry {
            slug: poet.slug,
            has_avatar: poet.has_avatar,
        }
    }
}

pub struct PoetProfile {
    pub name: String,
    pub slug: String,
    pub nickname: Option<String>,
    pub bio: Option<String>,
    pub era: Term,
    pub poems_count: i32,
    pub has_avatar: bool,
}

pub struct PoetSlug {
    pub slug: String,
    pub has_avatar: bool,
}

pub struct PoetBrief {
    pub name: String,
    pub slug: String,
    pub has_avatar: bool,
    pub is_anonymous: bool,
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

impl From<PoetBrief> for PoetRef {
    fn from(poet: PoetBrief) -> Self {
        PoetRef {
            name: poet.name,
            slug: poet.slug,
            has_avatar: poet.has_avatar,
            is_anonymous: poet.is_anonymous,
        }
    }
}

pub type PoetCursor = PageCursor<PoetPosition>;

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
