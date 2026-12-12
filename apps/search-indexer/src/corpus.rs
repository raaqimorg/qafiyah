use async_trait::async_trait;

use crate::docs::{PoemSource, PoetSource};
use crate::error::IndexerError;

#[async_trait]
pub(crate) trait CorpusSource: Send + Sync {
    async fn count(&self, is_poems: bool) -> Result<i64, IndexerError>;
    async fn poems_after(&self, after_id: i32, limit: i64)
    -> Result<Vec<PoemSource>, IndexerError>;
    async fn poets_after(&self, after_id: i32, limit: i64)
    -> Result<Vec<PoetSource>, IndexerError>;
}

pub(crate) struct Progress<'a> {
    pub index: &'a str,
    pub indexed: usize,
    pub total: i64,
}
