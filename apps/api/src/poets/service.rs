use async_trait::async_trait;

use crate::database::StoreError;
use crate::http::pagination::{Cursor, Page};
use crate::poets::types::{PoetProfile, PoetSlug};

pub const POETS_PER_PAGE: u32 = 30;

#[async_trait]
pub trait PoetRepository: Send + Sync {
    async fn get(&self, slug: &str) -> Result<Option<PoetProfile>, StoreError>;
    async fn alias_target(&self, slug: &str) -> Result<Option<String>, StoreError>;
    async fn count_with_poems(&self) -> Result<i32, StoreError>;
    async fn list_slugs(
        &self,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Page<PoetSlug, i32>, StoreError>;
}
