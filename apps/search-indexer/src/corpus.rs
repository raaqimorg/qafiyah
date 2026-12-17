use async_trait::async_trait;

use crate::docs::{CorpusPoem, CorpusPoet};
use crate::error::IndexerError;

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
