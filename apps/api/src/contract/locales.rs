use serde::Serialize;
use utoipa::ToSchema;

#[derive(Serialize, ToSchema)]
pub struct LocaleItem {
    /// A language code to pass as `locale`.
    #[schema(example = "en")]
    pub locale: String,
}

#[derive(Serialize, ToSchema)]
pub struct OriginalName {
    /// The name in Arabic.
    #[schema(example = "الطويل")]
    pub name: String,
}

#[derive(Serialize, ToSchema)]
pub struct NameTranslation {
    /// The language of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// The Arabic original.
    pub original: OriginalName,
}

#[derive(Serialize, ToSchema)]
pub struct TermTranslation {
    /// The language of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// A short explanation in that language.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// The Arabic original.
    pub original: OriginalName,
}

#[derive(Serialize, ToSchema)]
pub struct EndingTranslation {
    /// The language of the text, as passed in `locale`.
    #[schema(example = "en")]
    pub locale: String,
    /// A short name for the ending in that language.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// A short explanation in that language.
    pub description: String,
}
