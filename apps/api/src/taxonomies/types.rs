use serde::Serialize;
use utoipa::ToSchema;

use crate::translations::types::TermTranslation;

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CountedStats {
    /// The term's name in Arabic.
    #[schema(example = "الطويل")]
    pub name: String,
    /// The term's slug.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "altawil")]
    pub slug: String,
    /// Number of poems with this term, primary readings only.
    #[schema(example = 40697)]
    pub poems_count: i32,
    /// Number of poets with at least one such poem.
    #[schema(example = 3697)]
    pub poets_count: i32,
    /// Present only when the text is a translation: the language and the Arabic original.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<TermTranslation>,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PoemCountStats {
    /// The term's name in Arabic.
    #[schema(example = "الحكمة")]
    pub name: String,
    /// The term's slug.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "alhikma")]
    pub slug: String,
    /// Number of poems with this term, primary readings only.
    #[schema(example = 22521)]
    pub poems_count: i32,
    /// Present only when the text is a translation: the language and the Arabic original.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<TermTranslation>,
}

impl From<TermStats> for CountedStats {
    fn from(term: TermStats) -> Self {
        CountedStats {
            name: term.name,
            slug: term.slug,
            poems_count: term.poems_count,
            poets_count: term.poets_count,
            translation: None,
        }
    }
}

impl From<TermCount> for PoemCountStats {
    fn from(term: TermCount) -> Self {
        PoemCountStats {
            name: term.name,
            slug: term.slug,
            poems_count: term.poems_count,
            translation: None,
        }
    }
}

pub struct TermStats {
    pub name: String,
    pub slug: String,
    pub poems_count: i32,
    pub poets_count: i32,
}

pub struct TermCount {
    pub name: String,
    pub slug: String,
    pub poems_count: i32,
}

#[derive(Clone, Copy)]
pub enum Counted {
    Meters,
    Rhymes,
    Eras,
    PoemTypes,
}

#[derive(Clone, Copy)]
pub enum PoemCounted {
    Themes,
    Collections,
}

pub struct Term {
    pub name: String,
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
pub struct MeterRef {
    /// The meter's name in Arabic.
    #[schema(example = "الطويل")]
    pub name: String,
    /// The meter's slug, for `GET /meters/{slug}`.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "altawil")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
pub struct EraRef {
    /// The era's name in Arabic.
    #[schema(example = "جاهلي")]
    pub name: String,
    /// The era's slug, for `GET /eras/{slug}`.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "jahili")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
pub struct ThemeRef {
    /// The theme's name in Arabic.
    #[schema(example = "الحكمة")]
    pub name: String,
    /// The theme's slug, for `GET /themes/{slug}`.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "alhikma")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
pub struct RhymeRef {
    /// The rhyme letter's name in Arabic.
    #[schema(example = "ميم")]
    pub name: String,
    /// The rhyme's slug, for `GET /rhymes/{slug}`.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "meem")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
pub struct PoemTypeRef {
    /// The verse form's name in Arabic.
    #[schema(example = "عمودي")]
    pub name: String,
    /// The verse form's slug, for `GET /poem-types/{slug}`.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "amudi")]
    pub slug: String,
}

impl From<Term> for MeterRef {
    fn from(term: Term) -> Self {
        MeterRef {
            name: term.name,
            slug: term.slug,
        }
    }
}

impl From<Term> for EraRef {
    fn from(term: Term) -> Self {
        EraRef {
            name: term.name,
            slug: term.slug,
        }
    }
}

impl From<Term> for ThemeRef {
    fn from(term: Term) -> Self {
        ThemeRef {
            name: term.name,
            slug: term.slug,
        }
    }
}

impl From<Term> for RhymeRef {
    fn from(term: Term) -> Self {
        RhymeRef {
            name: term.name,
            slug: term.slug,
        }
    }
}

impl From<Term> for PoemTypeRef {
    fn from(term: Term) -> Self {
        PoemTypeRef {
            name: term.name,
            slug: term.slug,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::EraRef;

    #[test]
    fn every_reference_shares_the_same_wire_shape() {
        let era = serde_json::to_value(EraRef {
            name: "عباسي".into(),
            slug: "abbasi".into(),
        })
        .expect("serializable");
        assert_eq!(
            era.as_object().expect("object").keys().collect::<Vec<_>>(),
            ["name", "slug"]
        );
    }
}
