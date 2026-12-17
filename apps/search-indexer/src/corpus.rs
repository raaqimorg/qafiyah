use async_trait::async_trait;

use crate::error::IndexerError;

pub(crate) struct CorpusPoem {
    pub id: i32,
    pub slug: String,
    pub title: String,
    pub content: String,
    pub poet_name: String,
    pub poet_slug: String,
    pub poet_has_avatar: bool,
    pub poet_is_anonymous: bool,
    pub era_name: String,
    pub era_slug: String,
    pub meter_name: String,
    pub meter_slug: String,
    pub theme_slug: String,
    pub rhyme_slug: String,
    pub poem_type_slug: String,
    pub collection_slug: String,
    pub collection_name: String,
    pub poet_poem_count: i64,
    pub primary_id: i32,
    pub is_primary: bool,
    pub viewer_count: Option<i32>,
    pub title_en: String,
    pub content_en: String,
    pub poet_name_en: String,
}

pub(crate) struct CorpusPoet {
    pub id: i32,
    pub slug: String,
    pub name: String,
    pub nickname: String,
    pub era_name: String,
    pub era_slug: String,
    pub poem_count: i32,
    pub name_en: String,
    pub nickname_en: String,
}

#[async_trait]
pub(crate) trait Corpus: Send + Sync {
    async fn count_poems(&self) -> Result<i64, IndexerError>;
    async fn list_poems_after(
        &self,
        after_id: i32,
        limit: i64,
    ) -> Result<Vec<CorpusPoem>, IndexerError>;
    async fn list_poets_after(
        &self,
        after_id: i32,
        limit: i64,
    ) -> Result<Vec<CorpusPoet>, IndexerError>;
}

pub(crate) struct Progress<'a> {
    pub index_name: &'a str,
    pub indexed_count: usize,
    pub total_count: i64,
}
