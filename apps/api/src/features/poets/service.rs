use crate::database::StoreError;
use crate::features::poets::types::{PoetCursorKey, PoetListParams, PoetSummary};
use crate::features::search::service::SearchIndex;
use crate::features::search::types::SearchResults;
use crate::features::translations::repository::TranslationRepository;
use crate::features::translations::service::translate_poet_summaries;
use crate::http::pagination::Page;

pub const POETS_PER_PAGE: u32 = 30;

pub async fn list_poets(
    search: &dyn SearchIndex,
    translations: &dyn TranslationRepository,
    params: &PoetListParams,
    locale: Option<&str>,
) -> Result<SearchResults<Page<PoetSummary, PoetCursorKey>>, StoreError> {
    let mut poets = search.list_poets(params).await?;
    if let Some(locale) = locale {
        poets.results.items =
            translate_poet_summaries(translations, locale, poets.results.items).await?;
    }
    Ok(poets)
}
