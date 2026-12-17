use std::cmp::Reverse;

use async_trait::async_trait;
use diesel::prelude::*;
use diesel_async::RunQueryDsl;

use crate::database::corpus::{
    collection_stats, era_stats, meter_stats, poem_type_stats, rhyme_stats, theme_stats,
};
use crate::database::{PgPool, StoreError, require_value, to_i32};
use crate::features::taxonomies::types::{Taxonomy, TermStats};

#[async_trait]
pub trait TaxonomyRepository: Send + Sync {
    async fn list(&self, taxonomy: Taxonomy) -> Result<Vec<TermStats>, StoreError>;
    async fn find_by_slug(
        &self,
        taxonomy: Taxonomy,
        slug: &str,
    ) -> Result<Option<TermStats>, StoreError>;
}

pub struct PgTaxonomyRepository {
    pool: PgPool,
}

impl PgTaxonomyRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

type TermStatsRow<C> = (Option<String>, Option<String>, Option<C>, Option<C>);

type TermCountRow = (Option<String>, Option<String>, Option<i64>);

fn build_term_stats<C: TryInto<i32>>(
    (name, slug, poem_count, poet_count): TermStatsRow<C>,
) -> Result<TermStats, StoreError> {
    Ok(TermStats {
        name: require_value(name)?,
        slug: require_value(slug)?,
        poem_count: to_i32(require_value(poem_count)?)?,
        poet_count: Some(to_i32(require_value(poet_count)?)?),
        translation: None,
    })
}

fn build_term_count((name, slug, poem_count): TermCountRow) -> Result<TermStats, StoreError> {
    Ok(TermStats {
        name: require_value(name)?,
        slug: require_value(slug)?,
        poem_count: to_i32(require_value(poem_count)?)?,
        poet_count: None,
        translation: None,
    })
}

fn sort_by_poem_count(rows: Vec<TermCountRow>) -> Result<Vec<TermStats>, StoreError> {
    let mut terms = rows
        .into_iter()
        .map(build_term_count)
        .collect::<Result<Vec<_>, _>>()?;
    terms.sort_by_key(|term| Reverse(term.poem_count));
    Ok(terms)
}

#[async_trait]
impl TaxonomyRepository for PgTaxonomyRepository {
    async fn list(&self, taxonomy: Taxonomy) -> Result<Vec<TermStats>, StoreError> {
        let mut conn = self.pool.get().await?;
        match taxonomy {
            Taxonomy::Meter => meter_stats::table
                .select((
                    meter_stats::name,
                    meter_stats::slug,
                    meter_stats::poems_count,
                    meter_stats::poets_count,
                ))
                .order(meter_stats::name.asc())
                .load::<TermStatsRow<i64>>(&mut conn)
                .await?
                .into_iter()
                .map(build_term_stats)
                .collect(),
            Taxonomy::Rhyme => rhyme_stats::table
                .select((
                    rhyme_stats::name,
                    rhyme_stats::slug,
                    rhyme_stats::poems_count,
                    rhyme_stats::poets_count,
                ))
                .order(rhyme_stats::id.asc())
                .load::<TermStatsRow<i32>>(&mut conn)
                .await?
                .into_iter()
                .map(build_term_stats)
                .collect(),
            Taxonomy::Era => era_stats::table
                .select((
                    era_stats::name,
                    era_stats::slug,
                    era_stats::poems_count,
                    era_stats::poets_count,
                ))
                .order(era_stats::sort_order.asc())
                .load::<TermStatsRow<i64>>(&mut conn)
                .await?
                .into_iter()
                .map(build_term_stats)
                .collect(),
            Taxonomy::PoemType => poem_type_stats::table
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
                .load::<TermStatsRow<i64>>(&mut conn)
                .await?
                .into_iter()
                .map(build_term_stats)
                .collect(),
            Taxonomy::Theme => sort_by_poem_count(
                theme_stats::table
                    .select((
                        theme_stats::name,
                        theme_stats::slug,
                        theme_stats::poems_count,
                    ))
                    .load::<TermCountRow>(&mut conn)
                    .await?,
            ),
            Taxonomy::Collection => sort_by_poem_count(
                collection_stats::table
                    .select((
                        collection_stats::name,
                        collection_stats::slug,
                        collection_stats::poems_count,
                    ))
                    .load::<TermCountRow>(&mut conn)
                    .await?,
            ),
        }
    }

    async fn find_by_slug(
        &self,
        taxonomy: Taxonomy,
        slug: &str,
    ) -> Result<Option<TermStats>, StoreError> {
        let mut conn = self.pool.get().await?;
        let term = match taxonomy {
            Taxonomy::Meter => meter_stats::table
                .select((
                    meter_stats::name,
                    meter_stats::slug,
                    meter_stats::poems_count,
                    meter_stats::poets_count,
                ))
                .filter(meter_stats::slug.eq(slug))
                .first::<TermStatsRow<i64>>(&mut conn)
                .await
                .optional()?
                .map(build_term_stats),
            Taxonomy::Rhyme => rhyme_stats::table
                .select((
                    rhyme_stats::name,
                    rhyme_stats::slug,
                    rhyme_stats::poems_count,
                    rhyme_stats::poets_count,
                ))
                .filter(rhyme_stats::slug.eq(slug))
                .first::<TermStatsRow<i32>>(&mut conn)
                .await
                .optional()?
                .map(build_term_stats),
            Taxonomy::Era => era_stats::table
                .select((
                    era_stats::name,
                    era_stats::slug,
                    era_stats::poems_count,
                    era_stats::poets_count,
                ))
                .filter(era_stats::slug.eq(slug))
                .first::<TermStatsRow<i64>>(&mut conn)
                .await
                .optional()?
                .map(build_term_stats),
            Taxonomy::PoemType => poem_type_stats::table
                .select((
                    poem_type_stats::name,
                    poem_type_stats::slug,
                    poem_type_stats::poems_count,
                    poem_type_stats::poets_count,
                ))
                .filter(poem_type_stats::slug.eq(slug))
                .first::<TermStatsRow<i64>>(&mut conn)
                .await
                .optional()?
                .map(build_term_stats),
            Taxonomy::Theme => theme_stats::table
                .select((
                    theme_stats::name,
                    theme_stats::slug,
                    theme_stats::poems_count,
                ))
                .filter(theme_stats::slug.eq(slug))
                .first::<TermCountRow>(&mut conn)
                .await
                .optional()?
                .map(build_term_count),
            Taxonomy::Collection => collection_stats::table
                .select((
                    collection_stats::name,
                    collection_stats::slug,
                    collection_stats::poems_count,
                ))
                .filter(collection_stats::slug.eq(slug))
                .first::<TermCountRow>(&mut conn)
                .await
                .optional()?
                .map(build_term_count),
        };
        term.transpose()
    }
}
