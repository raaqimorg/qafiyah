use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::features::poems::types::PoemRef;
use crate::features::poets::types::PoetRef;
use crate::features::taxonomies::types::Term;
use crate::features::translations::types::{Locale, TermTranslation};
use crate::http::pagination::IdCursor;

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Feeling {
    #[serde(skip)]
    pub id: i32,
    /// The feeling's name in Arabic, a verbal noun with its article.
    #[schema(example = "الحزن")]
    pub name: String,
    /// The feeling's slug, for `GET /feelings/{slug}`.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "alhuzn")]
    pub slug: String,
    /// The word on the Feelings Wheel that this feeling translates. Absent for a feeling that the wheel does not have.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(example = "Sad")]
    pub wheel_name: Option<String>,
    /// The slug of the feeling above this one. Absent for the seven core feelings.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(pattern = "^[a-z][a-z-]*$", example = "alhuzn")]
    pub parent_slug: Option<String>,
    /// Number of verses that express this feeling or a feeling below it, each verse counted once. At least 1, since a feeling with no verses is left out.
    #[schema(example = 1200)]
    pub verse_count: i32,
    /// Present only when the text is a translation: the locale and the Arabic original.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<TermTranslation>,
}

#[derive(Serialize, ToSchema)]
pub struct FeelingRef {
    /// The feeling's name in Arabic.
    #[schema(example = "الوحشة")]
    pub name: String,
    /// The feeling's slug, for `GET /feelings/{slug}`.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "alwahsha")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
pub struct FeelingVerse {
    /// The verse's parts in reading order, usually two parts.
    pub parts: Vec<String>,
    /// The verse's position in its poem, from 1.
    #[schema(example = 3)]
    pub position: i32,
    /// The verse's strongest feeling within the requested feeling's branch. A verse can express up to three feelings.
    pub feeling: FeelingRef,
    /// The poem that holds the verse.
    pub poem: PoemRef,
    /// The poem's poet.
    pub poet: PoetRef,
    /// The poem's era.
    pub era: Term,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub struct ListVersesQuery {
    /// The `nextCursor` or `previousCursor` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    pub cursor: Option<IdCursor>,
    /// A locale from GET /locales, for the verses and names in that locale. Arabic when left out, `ar`, or a locale that GET /locales does not list. The `Content-Language` header names the locale returned.
    #[param(inline, example = "en")]
    pub locale: Option<Locale>,
}

pub struct FeelingRow {
    pub id: i32,
    pub parent_id: Option<i32>,
    pub slug: String,
    pub name: String,
    pub wheel_name: Option<String>,
    pub sort_order: i32,
    pub verse_count: i32,
}
