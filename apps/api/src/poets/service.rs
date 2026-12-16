use crate::database::StoreError;
use crate::http::pagination::Page;
use crate::poets::types::{PoetCursorKey, PoetListParams, PoetSummary};
use crate::search::service::SearchIndex;
use crate::search::types::SearchResults;
use crate::translations::repository::TranslationRepository;
use crate::translations::service::translate_poet_summaries;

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
