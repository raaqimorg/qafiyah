use serde::Serialize;
use utoipa::ToSchema;

#[derive(Serialize, ToSchema)]
pub struct LocaleItem {
    /// A language code to pass as `locale`.
    #[schema(example = "en")]
    pub locale: String,
}
