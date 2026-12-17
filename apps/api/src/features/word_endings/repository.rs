use async_trait::async_trait;
use diesel::prelude::*;
use diesel_async::RunQueryDsl;

use crate::database::corpus::{word_ending_words, word_endings};
use crate::database::{PgPool, StoreError};
use crate::features::word_endings::types::{WordEndingSummary, WordEndingWord};
use crate::http::pagination::{self, Cursor, Page};

#[async_trait]
pub trait WordEndingRepository: Send + Sync {
    async fn find_by_slug(&self, slug: &str) -> Result<Option<WordEndingSummary>, StoreError>;
    async fn list_by_endings(
        &self,
        endings: &[String],
    ) -> Result<Vec<WordEndingSummary>, StoreError>;
    async fn list_children(
        &self,
        parent_ending: Option<&str>,
    ) -> Result<Vec<WordEndingSummary>, StoreError>;
    async fn list_slugs(&self) -> Result<Vec<String>, StoreError>;
    async fn list_words(
        &self,
        ending: &str,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Page<WordEndingWord, i32>, StoreError>;
}

pub struct PgWordEndingRepository {
    pool: PgPool,
}

impl PgWordEndingRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

type WordEndingRow = (String, String, i32);

fn word_ending_from_row((ending, slug, word_count): WordEndingRow) -> WordEndingSummary {
    WordEndingSummary {
        ending,
        slug,
        word_count: word_count.cast_unsigned(),
        translation: None,
    }
}

const WORD_ENDING_COLUMNS: (
    word_endings::ending,
    word_endings::slug,
    word_endings::word_count,
) = (
    word_endings::ending,
    word_endings::slug,
    word_endings::word_count,
);

#[async_trait]
impl WordEndingRepository for PgWordEndingRepository {
    async fn find_by_slug(&self, slug: &str) -> Result<Option<WordEndingSummary>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(word_endings::table
            .filter(word_endings::slug.eq(slug))
            .select(WORD_ENDING_COLUMNS)
            .first::<WordEndingRow>(&mut conn)
            .await
            .optional()?
            .map(word_ending_from_row))
    }

    async fn list_by_endings(
        &self,
        endings: &[String],
    ) -> Result<Vec<WordEndingSummary>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(word_endings::table
            .filter(word_endings::ending.eq_any(endings))
            .select(WORD_ENDING_COLUMNS)
            .load::<WordEndingRow>(&mut conn)
            .await?
            .into_iter()
            .map(word_ending_from_row)
            .collect())
    }

    async fn list_children(
        &self,
        parent_ending: Option<&str>,
    ) -> Result<Vec<WordEndingSummary>, StoreError> {
        let mut conn = self.pool.get().await?;
        let query = word_endings::table.select(WORD_ENDING_COLUMNS).into_boxed();
        let query = match parent_ending {
            Some(parent_ending) => {
                query.filter(word_endings::parent_ending.eq(parent_ending.to_string()))
            }
            None => query.filter(word_endings::parent_ending.is_null()),
        };
        Ok(query
            .order((word_endings::word_count.desc(), word_endings::ending.asc()))
            .load::<WordEndingRow>(&mut conn)
            .await?
            .into_iter()
            .map(word_ending_from_row)
            .collect())
    }

    async fn list_slugs(&self) -> Result<Vec<String>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(word_endings::table
            .select(word_endings::slug)
            .order(word_endings::ending.asc())
            .load::<String>(&mut conn)
            .await?)
    }

    async fn list_words(
        &self,
        ending: &str,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Page<WordEndingWord, i32>, StoreError> {
        let (first, last) = pagination::rank_window(cursor, page_size);
        let mut conn = self.pool.get().await?;
        let query = word_ending_words::table
            .filter(word_ending_words::ending.eq(ending))
            .filter(word_ending_words::rank.between(first, last))
            .select((
                word_ending_words::rank,
                word_ending_words::word,
                word_ending_words::use_count,
                word_ending_words::final_use_count,
            ))
            .into_boxed();
        let query = if cursor.is_some_and(Cursor::is_before) {
            query.order(word_ending_words::rank.desc())
        } else {
            query.order(word_ending_words::rank.asc())
        };
        let rows = query.load::<(i32, String, i32, i32)>(&mut conn).await?;
        Ok(
            pagination::build_page(rows, cursor, page_size, |(rank, ..)| *rank).map(
                |(_, word, use_count, final_use_count)| WordEndingWord {
                    word,
                    use_count: use_count.cast_unsigned(),
                    final_use_count: final_use_count.cast_unsigned(),
                    meaning: None,
                },
            ),
        )
    }
}
