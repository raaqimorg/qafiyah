use async_trait::async_trait;
use diesel::dsl;
use diesel::prelude::*;
use diesel_async::RunQueryDsl;

use crate::db::PgPool;
use crate::domain::StoreError;
use crate::domain::translations::{TextRequest, Texts, TranslationRepository};

pub struct PgTranslations {
    pool: PgPool,
}

impl PgTranslations {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl TranslationRepository for PgTranslations {
    async fn published(&self, locale: &str) -> Result<bool, StoreError> {
        use crate::db::corpus::translation_locales::dsl as published;
        let mut conn = self.pool.get().await?;
        Ok(diesel::select(dsl::exists(
            published::translation_locales.filter(published::locale.eq(locale)),
        ))
        .get_result(&mut conn)
        .await?)
    }

    async fn texts(&self, locale: &str, request: &TextRequest) -> Result<Texts, StoreError> {
        let pooled = self.pool.get().await?;
        Ok(crate::db::localize::texts(&pooled, locale, request).await?)
    }

    async fn published_locales(&self) -> Result<Vec<String>, StoreError> {
        use crate::db::corpus::translation_locales::dsl as published;
        let mut conn = self.pool.get().await?;
        Ok(published::translation_locales
            .select(published::locale)
            .order(published::locale.asc())
            .load(&mut conn)
            .await?)
    }
}
