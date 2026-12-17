use serde::Serialize;
use utoipa::ToSchema;

use crate::features::translations::types::TermTranslation;
use crate::http::error::Resource;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Taxonomy {
    Era,
    Meter,
    Rhyme,
    Theme,
    Collection,
    PoemType,
}

impl Taxonomy {
    pub fn resource(self) -> Resource {
        Resource::Term(self)
    }

    pub fn log_field(self) -> &'static str {
        match self {
            Taxonomy::Era => "era_slug",
            Taxonomy::Meter => "meter_slug",
            Taxonomy::Rhyme => "rhyme_slug",
            Taxonomy::Theme => "theme_slug",
            Taxonomy::Collection => "collection_slug",
            Taxonomy::PoemType => "poem_type_slug",
        }
    }
}

#[derive(Serialize, ToSchema)]
pub struct Term {
    /// The term's name in Arabic.
    #[schema(example = "الطويل")]
    pub name: String,
    /// The term's slug, for the route of its taxonomy, such as `GET /meters/{slug}`.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "altawil")]
    pub slug: String,
}

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TermStats {
    /// The term's name in Arabic.
    #[schema(example = "الطويل")]
    pub name: String,
    /// The term's slug.
    #[schema(pattern = "^[a-z][a-z-]*$", example = "altawil")]
    pub slug: String,
    /// Number of poems with this term, primary poems only.
    #[schema(example = 40697)]
    pub poem_count: i32,
    /// Number of poets with at least one such poem. Left out for themes, collections, and facets.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(nullable = false, example = 3697)]
    pub poet_count: Option<i32>,
    /// Present only when the text is a translation: the locale and the Arabic original.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translation: Option<TermTranslation>,
}

#[cfg(test)]
mod tests {
    use super::{Term, TermStats};

    #[test]
    fn a_term_has_only_a_name_and_a_slug() {
        let term = serde_json::to_value(Term {
            name: "عباسي".into(),
            slug: "abbasi".into(),
        })
        .expect("serializable");
        assert_eq!(
            term.as_object().expect("object").keys().collect::<Vec<_>>(),
            ["name", "slug"]
        );
    }

    #[test]
    fn term_stats_without_a_poet_count_leave_the_field_out() {
        let stats = serde_json::to_value(TermStats {
            name: "الحكمة".into(),
            slug: "alhikma".into(),
            poem_count: 3,
            poet_count: None,
            translation: None,
        })
        .expect("serializable");
        assert_eq!(stats["poemCount"], 3);
        assert!(stats.get("poetCount").is_none());
    }
}
