use std::cmp::Reverse;

use async_trait::async_trait;
use diesel::prelude::*;
use diesel_async::RunQueryDsl;

use crate::database::corpus::{
    collection_stats, era_stats, meter_stats, poem_type_stats, rhyme_stats, theme_stats,
};
use crate::database::{PgPool, StoreError, int, present};
use crate::taxonomies::service::TaxonomyRepository;
use crate::taxonomies::types::{Counted, PoemCounted, TermCount, TermStats};

pub struct PgTaxonomy {
    pool: PgPool,
}

impl PgTaxonomy {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

type CountedRow<C> = (Option<String>, Option<String>, Option<C>, Option<C>);

type PoemCountRow = (Option<String>, Option<String>, Option<i64>);

fn counted<C: TryInto<i32>>(
    (name, slug, poems, poets): CountedRow<C>,
) -> Result<TermStats, StoreError> {
    Ok(TermStats {
        name: present(name)?,
        slug: present(slug)?,
        poems_count: int(present(poems)?)?,
        poets_count: int(present(poets)?)?,
    })
}

fn poem_counted((name, slug, poems): PoemCountRow) -> Result<TermCount, StoreError> {
    Ok(TermCount {
        name: present(name)?,
        slug: present(slug)?,
        poems_count: int(present(poems)?)?,
    })
}

#[async_trait]
impl TaxonomyRepository for PgTaxonomy {
    async fn list_counted(&self, kind: Counted) -> Result<Vec<TermStats>, StoreError> {
        let mut conn = self.pool.get().await?;
        match kind {
            Counted::Meters => meter_stats::table
                .select((
                    meter_stats::name,
                    meter_stats::slug,
                    meter_stats::poems_count,
                    meter_stats::poets_count,
                ))
                .order(meter_stats::name.asc())
                .load::<CountedRow<i64>>(&mut conn)
                .await?
                .into_iter()
                .map(counted)
                .collect(),
            Counted::Rhymes => rhyme_stats::table
                .select((
                    rhyme_stats::name,
                    rhyme_stats::slug,
                    rhyme_stats::poems_count,
                    rhyme_stats::poets_count,
                ))
                .order(rhyme_stats::id.asc())
                .load::<CountedRow<i32>>(&mut conn)
                .await?
                .into_iter()
                .map(counted)
                .collect(),
            Counted::Eras => era_stats::table
                .select((
                    era_stats::name,
                    era_stats::slug,
                    era_stats::poems_count,
                    era_stats::poets_count,
                ))
                .order(era_stats::sort_order.asc())
                .load::<CountedRow<i64>>(&mut conn)
                .await?
                .into_iter()
                .map(counted)
                .collect(),
            Counted::PoemTypes => poem_type_stats::table
                .select((
                    poem_type_stats::name,
                    poem_type_stats::slug,
                    poem_type_stats::poems_count,
                    poem_type_stats::poets_count,
                ))
                .order((
                    poem_type_stats::poems_count.desc(),
                    poem_type_stats::id.asc(),
                ))
                .load::<CountedRow<i64>>(&mut conn)
                .await?
                .into_iter()
                .map(counted)
                .collect(),
        }
    }

    async fn get_counted(
        &self,
        kind: Counted,
        slug: &str,
    ) -> Result<Option<TermStats>, StoreError> {
        let mut conn = self.pool.get().await?;
        let row = match kind {
            Counted::Meters => meter_stats::table
                .select((
                    meter_stats::name,
                    meter_stats::slug,
                    meter_stats::poems_count,
                    meter_stats::poets_count,
                ))
                .filter(meter_stats::slug.eq(slug))
                .first::<CountedRow<i64>>(&mut conn)
                .await
                .optional()?
                .map(counted),
            Counted::Rhymes => rhyme_stats::table
                .select((
                    rhyme_stats::name,
                    rhyme_stats::slug,
                    rhyme_stats::poems_count,
                    rhyme_stats::poets_count,
                ))
                .filter(rhyme_stats::slug.eq(slug))
                .first::<CountedRow<i32>>(&mut conn)
                .await
                .optional()?
                .map(counted),
            Counted::Eras => era_stats::table
                .select((
                    era_stats::name,
                    era_stats::slug,
                    era_stats::poems_count,
                    era_stats::poets_count,
                ))
                .filter(era_stats::slug.eq(slug))
                .first::<CountedRow<i64>>(&mut conn)
                .await
                .optional()?
                .map(counted),
            Counted::PoemTypes => poem_type_stats::table
                .select((
                    poem_type_stats::name,
                    poem_type_stats::slug,
                    poem_type_stats::poems_count,
                    poem_type_stats::poets_count,
                ))
                .filter(poem_type_stats::slug.eq(slug))
                .first::<CountedRow<i64>>(&mut conn)
                .await
                .optional()?
                .map(counted),
        };
        row.transpose()
    }

    async fn list_by_poem_count(&self, kind: PoemCounted) -> Result<Vec<TermCount>, StoreError> {
        let mut conn = self.pool.get().await?;
        let rows = match kind {
            PoemCounted::Themes => {
                theme_stats::table
                    .select((
                        theme_stats::name,
                        theme_stats::slug,
                        theme_stats::poems_count,
                    ))
                    .load::<PoemCountRow>(&mut conn)
                    .await?
            }
            PoemCounted::Collections => {
                collection_stats::table
                    .select((
                        collection_stats::name,
                        collection_stats::slug,
                        collection_stats::poems_count,
                    ))
                    .load::<PoemCountRow>(&mut conn)
                    .await?
            }
        };
        let mut stats = rows
            .into_iter()
            .map(poem_counted)
            .collect::<Result<Vec<_>, _>>()?;
        stats.sort_by_key(|row| Reverse(row.poems_count));
        Ok(stats)
    }

    async fn get_by_poem_count(
        &self,
        kind: PoemCounted,
        slug: &str,
    ) -> Result<Option<TermCount>, StoreError> {
        let mut conn = self.pool.get().await?;
        let row = match kind {
            PoemCounted::Themes => theme_stats::table
                .select((
                    theme_stats::name,
                    theme_stats::slug,
                    theme_stats::poems_count,
                ))
                .filter(theme_stats::slug.eq(slug))
                .first::<PoemCountRow>(&mut conn)
                .await
                .optional()?,
            PoemCounted::Collections => collection_stats::table
                .select((
                    collection_stats::name,
                    collection_stats::slug,
                    collection_stats::poems_count,
                ))
                .filter(collection_stats::slug.eq(slug))
                .first::<PoemCountRow>(&mut conn)
                .await
                .optional()?,
        };
        row.map(poem_counted).transpose()
    }
}
