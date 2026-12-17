use async_trait::async_trait;
use diesel::prelude::*;
use diesel_async::RunQueryDsl;

use crate::database::corpus::{eras, poet_former_slugs, poet_stats, poets};
use crate::database::{PgPool, StoreError, to_i32};
use crate::features::poets::types::{Poet, PoetSitemapEntry};
use crate::features::taxonomies::types::Term;
use crate::http::pagination::{self, Cursor, Page};

#[async_trait]
pub trait PoetRepository: Send + Sync {
    async fn find_by_slug(&self, slug: &str) -> Result<Option<Poet>, StoreError>;
    async fn find_by_former_slug(&self, slug: &str) -> Result<Option<String>, StoreError>;
    async fn count(&self) -> Result<i32, StoreError>;
    async fn list_slugs(
        &self,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Page<PoetSitemapEntry, i32>, StoreError>;
}

pub struct PgPoetRepository {
    pool: PgPool,
}

impl PgPoetRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

type PoetRow = (
    String,
    String,
    Option<String>,
    Option<String>,
    bool,
    String,
    String,
    Option<i64>,
);

#[async_trait]
impl PoetRepository for PgPoetRepository {
    async fn find_by_slug(&self, slug: &str) -> Result<Option<Poet>, StoreError> {
        let mut conn = self.pool.get().await?;
        let row = poets::table
            .inner_join(eras::table)
            .left_join(poet_stats::table.on(poet_stats::slug.eq(poets::slug.nullable())))
            .filter(poets::slug.eq(slug))
            .filter(poets::is_hidden.eq(false))
            .select((
                poets::name,
                poets::slug,
                poets::nickname,
                poets::biography,
                poets::has_avatar,
                eras::name,
                eras::slug,
                poet_stats::poem_count.nullable(),
            ))
            .first::<PoetRow>(&mut conn)
            .await
            .optional()?;
        let Some((name, slug, nickname, biography, has_avatar, era_name, era_slug, poem_count)) =
            row
        else {
            return Ok(None);
        };
        Ok(Some(Poet {
            name,
            slug,
            nickname,
            biography,
            era: Term {
                name: era_name,
                slug: era_slug,
            },
            poem_count: to_i32(poem_count.unwrap_or(0))?,
            has_avatar,
            translation: None,
        }))
    }

    async fn find_by_former_slug(&self, slug: &str) -> Result<Option<String>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(poet_former_slugs::table
            .inner_join(poets::table)
            .filter(poet_former_slugs::slug.eq(slug))
            .filter(poets::is_hidden.eq(false))
            .select(poets::slug)
            .first::<String>(&mut conn)
            .await
            .optional()?)
    }

    async fn count(&self) -> Result<i32, StoreError> {
        let mut conn = self.pool.get().await?;
        let total: i64 = poets::table
            .inner_join(poet_stats::table.on(poet_stats::id.eq(poets::id)))
            .filter(poet_stats::poem_count.gt(0))
            .count()
            .get_result(&mut conn)
            .await?;
        to_i32(total)
    }

    async fn list_slugs(
        &self,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Page<PoetSitemapEntry, i32>, StoreError> {
        let mut conn = self.pool.get().await?;
        let query = poets::table
            .inner_join(poet_stats::table.on(poet_stats::id.eq(poets::id)))
            .filter(poet_stats::poem_count.gt(0))
            .select((poets::id, poets::slug, poets::has_avatar))
            .limit(pagination::fetch_limit(page_size))
            .into_boxed();
        let query = match cursor {
            None => query.order(poets::id.asc()),
            Some(Cursor::After(id)) => query.filter(poets::id.gt(*id)).order(poets::id.asc()),
            Some(Cursor::Before(id)) => query.filter(poets::id.lt(*id)).order(poets::id.desc()),
        };
        let rows = query.load::<(i32, String, bool)>(&mut conn).await?;
        Ok(
            pagination::build_page(rows, cursor, page_size, |(id, _, _)| *id)
                .map(|(_, slug, has_avatar)| PoetSitemapEntry { slug, has_avatar }),
        )
    }
}
