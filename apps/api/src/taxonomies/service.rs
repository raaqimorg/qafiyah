use async_trait::async_trait;

use crate::database::StoreError;
use crate::taxonomies::types::{Counted, PoemCounted, TermCount, TermStats};

#[async_trait]
pub trait TaxonomyRepository: Send + Sync {
    async fn list_counted(&self, kind: Counted) -> Result<Vec<TermStats>, StoreError>;
    async fn get_counted(&self, kind: Counted, slug: &str)
    -> Result<Option<TermStats>, StoreError>;
    async fn list_by_poem_count(&self, kind: PoemCounted) -> Result<Vec<TermCount>, StoreError>;
    async fn get_by_poem_count(
        &self,
        kind: PoemCounted,
        slug: &str,
    ) -> Result<Option<TermCount>, StoreError>;
}
