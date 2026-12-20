use async_trait::async_trait;
use diesel::prelude::*;
use diesel_async::RunQueryDsl;

use crate::database::corpus::{
    eras, feeling_branch_verses, feeling_stats, feelings, poem_verses, poems, poets, verses,
};
use crate::database::{PgPool, StoreError, require_value, to_i32};
use crate::features::feelings::types::{FeelingRef, FeelingRow, FeelingVerse};
use crate::features::poems::types::PoemRef;
use crate::features::poets::types::PoetRef;
use crate::features::taxonomies::types::Term;
use crate::http::pagination::{self, Cursor, Page};

#[async_trait]
pub trait FeelingRepository: Send + Sync {
    async fn list(&self) -> Result<Vec<FeelingRow>, StoreError>;
    async fn list_verses(
        &self,
        feeling_id: i32,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Page<FeelingVerse, i32>, StoreError>;
}

pub struct PgFeelingRepository {
    pool: PgPool,
}

impl PgFeelingRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

type FeelingRowTuple = (
    i32,
    Option<i32>,
    String,
    String,
    Option<String>,
    i32,
    Option<i32>,
    Option<i64>,
);

type FeelingVerseRow = (
    String,
    i32,
    String,
    String,
    String,
    String,
    String,
    String,
    bool,
    bool,
    String,
    String,
);

fn feeling_verse_from_row(
    (
        content,
        position,
        feeling_name,
        feeling_slug,
        title,
        poem_slug,
        poet_name,
        poet_slug,
        has_avatar,
        is_anonymous,
        era_name,
        era_slug,
    ): FeelingVerseRow,
) -> FeelingVerse {
    FeelingVerse {
        parts: content.split('*').map(str::to_string).collect(),
        position,
        feeling: FeelingRef {
            name: feeling_name,
            slug: feeling_slug,
        },
        poem: PoemRef {
            title,
            slug: poem_slug,
        },
        poet: PoetRef {
            name: poet_name,
            slug: poet_slug,
            has_avatar,
            is_anonymous,
        },
        era: Term {
            name: era_name,
            slug: era_slug,
        },
    }
}

#[async_trait]
impl FeelingRepository for PgFeelingRepository {
    async fn list(&self) -> Result<Vec<FeelingRow>, StoreError> {
        let mut conn = self.pool.get().await?;
        feelings::table
            .left_join(feeling_stats::table.on(feeling_stats::id.eq(feelings::id)))
            .select((
                feelings::id,
                feelings::parent_id,
                feelings::slug,
                feelings::name,
                feelings::wheel_name,
                feelings::sort_order,
                feeling_stats::id.nullable(),
                feeling_stats::verse_count.nullable(),
            ))
            .order(feelings::id.asc())
            .load::<FeelingRowTuple>(&mut conn)
            .await?
            .into_iter()
            .map(
                |(id, parent_id, slug, name, wheel_name, sort_order, stats_id, verse_count)| {
                    Ok(FeelingRow {
                        id,
                        parent_id,
                        slug,
                        name,
                        wheel_name,
                        sort_order,
                        verse_count: match stats_id {
                            Some(_) => to_i32(require_value(verse_count)?)?,
                            None => 0,
                        },
                    })
                },
            )
            .collect()
    }

    async fn list_verses(
        &self,
        feeling_id: i32,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Page<FeelingVerse, i32>, StoreError> {
        let (first, last) = pagination::rank_window(cursor, page_size);
        let mut conn = self.pool.get().await?;
        let query = feeling_branch_verses::table
            .inner_join(
                feelings::table.on(feelings::id.eq(feeling_branch_verses::verse_feeling_id)),
            )
            .inner_join(
                poem_verses::table.on(poem_verses::poem_id
                    .eq(feeling_branch_verses::poem_id)
                    .and(poem_verses::position.eq(feeling_branch_verses::position))),
            )
            .inner_join(verses::table.on(verses::id.eq(poem_verses::verse_id)))
            .inner_join(poems::table.on(poems::id.eq(feeling_branch_verses::poem_id)))
            .inner_join(poets::table.on(poets::id.eq(poems::poet_id)))
            .inner_join(eras::table.on(eras::id.eq(poems::era_id)))
            .filter(feeling_branch_verses::feeling_id.eq(feeling_id))
            .select((
                feeling_branch_verses::rank,
                (
                    verses::content,
                    feeling_branch_verses::position,
                    feelings::name,
                    feelings::slug,
                    poems::title,
                    poems::slug,
                    poets::name,
                    poets::slug,
                    poets::has_avatar,
                    poets::is_anonymous,
                    eras::name,
                    eras::slug,
                ),
            ))
            .filter(feeling_branch_verses::rank.between(first, last))
            .into_boxed();
        let query = if cursor.is_some_and(Cursor::is_before) {
            query.order(feeling_branch_verses::rank.desc())
        } else {
            query.order(feeling_branch_verses::rank.asc())
        };
        let rows = query.load::<(i32, FeelingVerseRow)>(&mut conn).await?;
        Ok(
            pagination::build_page(rows, cursor, page_size, |(rank, _)| *rank)
                .map(|(_, row)| feeling_verse_from_row(row)),
        )
    }
}
