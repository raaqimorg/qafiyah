use std::collections::HashMap;

use async_trait::async_trait;
use diesel::dsl;
use diesel::prelude::*;
use diesel_async::{AsyncPgConnection, RunQueryDsl};

use crate::db::PgPool;
use crate::db::corpus::{
    collection_translations, collections, era_translations, eras, meter_translations, meters,
    poem_type_translations, poem_types, rhyme_translations, rhymes, theme_translations, themes,
};
use crate::domain::StoreError;
use crate::domain::translations::{
    EndingText, PoemText, PoetText, TermKind, TermText, TranslationRepository,
};

pub struct PgTranslations {
    pool: PgPool,
}

impl PgTranslations {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

type Conn = AsyncPgConnection;
type TermRow = (String, String, Option<String>);

async fn term_rows(conn: &mut Conn, locale: &str, kind: TermKind) -> QueryResult<Vec<TermRow>> {
    match kind {
        TermKind::Eras => {
            eras::table
                .inner_join(era_translations::table)
                .filter(era_translations::locale.eq(locale))
                .select((
                    eras::slug,
                    era_translations::name,
                    era_translations::description,
                ))
                .load(conn)
                .await
        }
        TermKind::Meters => {
            meters::table
                .inner_join(meter_translations::table)
                .filter(meter_translations::locale.eq(locale))
                .select((
                    meters::slug,
                    meter_translations::name,
                    meter_translations::description,
                ))
                .load(conn)
                .await
        }
        TermKind::Rhymes => {
            rhymes::table
                .inner_join(rhyme_translations::table)
                .filter(rhyme_translations::locale.eq(locale))
                .select((
                    rhymes::slug,
                    rhyme_translations::name,
                    rhyme_translations::description,
                ))
                .load(conn)
                .await
        }
        TermKind::Themes => {
            themes::table
                .inner_join(theme_translations::table)
                .filter(theme_translations::locale.eq(locale))
                .select((
                    themes::slug,
                    theme_translations::name,
                    theme_translations::description,
                ))
                .load(conn)
                .await
        }
        TermKind::Collections => {
            collections::table
                .inner_join(collection_translations::table)
                .filter(collection_translations::locale.eq(locale))
                .select((
                    collections::slug,
                    collection_translations::name,
                    collection_translations::description,
                ))
                .load(conn)
                .await
        }
        TermKind::PoemTypes => {
            poem_types::table
                .inner_join(poem_type_translations::table)
                .filter(poem_type_translations::locale.eq(locale))
                .select((
                    poem_types::slug,
                    poem_type_translations::name,
                    poem_type_translations::description,
                ))
                .load(conn)
                .await
        }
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

    async fn poem_text(&self, locale: &str, slug: &str) -> Result<Option<PoemText>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(crate::db::localize::poem_text(&mut conn, locale, slug).await?)
    }

    async fn poem_titles(
        &self,
        locale: &str,
        slugs: &[String],
    ) -> Result<HashMap<String, String>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(crate::db::localize::poem_titles(&mut conn, locale, slugs).await?)
    }

    async fn poet_texts(
        &self,
        locale: &str,
        slugs: &[String],
    ) -> Result<HashMap<String, PoetText>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(crate::db::localize::poet_texts(&mut conn, locale, slugs).await?)
    }

    async fn term_texts(
        &self,
        locale: &str,
        kind: TermKind,
    ) -> Result<HashMap<String, TermText>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(term_rows(&mut conn, locale, kind)
            .await?
            .into_iter()
            .map(|(slug, name, description)| (slug, TermText { name, description }))
            .collect())
    }

    async fn feeling_texts(&self, locale: &str) -> Result<HashMap<String, TermText>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(crate::db::localize::feeling_texts(&mut conn, locale).await?)
    }

    async fn ending_texts(&self, locale: &str) -> Result<HashMap<String, EndingText>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(crate::db::localize::ending_texts(&mut conn, locale).await?)
    }

    async fn glosses(
        &self,
        locale: &str,
        words: &[String],
    ) -> Result<HashMap<String, String>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(crate::db::localize::glosses(&mut conn, locale, words).await?)
    }

    async fn verse_texts(
        &self,
        locale: &str,
        verses: &[(String, i32)],
    ) -> Result<HashMap<(String, i32), String>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(crate::db::localize::verse_texts(&mut conn, locale, verses).await?)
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
