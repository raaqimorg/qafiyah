use std::collections::HashMap;

use async_trait::async_trait;
use diesel::dsl::{count_star, exists};
use diesel::pg::Pg;
use diesel::prelude::*;
use diesel::sql_types::{Bool, Integer, Json, Nullable};
use diesel_async::{AsyncPgConnection, RunQueryDsl};
use futures_util::future::try_join_all;
use serde::Deserialize;

use crate::database::corpus::{
    collection_stats, collections, era_stats, eras, meter_stats, meters, poem_aliases,
    poem_relations, poem_types, poem_verses, poems, poet_stats, poets, rhyme_stats, rhymes,
    theme_stats, themes, verses,
};
use crate::database::{PgPool, StoreError, Uncached, int};
use crate::http::pagination::{self, Cursor, Page};
use crate::poems::service::PoemRepository;
use crate::poems::types::{
    Facets, Filter, PoemFilters, PoemLink, PoemRecord, PoemSummary, RandomPoem, Recension,
};
use crate::poets::types::PoetBrief;
use crate::taxonomies::types::{Term, TermStats};

pub struct PgPoems {
    pool: PgPool,
}

impl PgPoems {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

type PoemListRow = (String, String, String, String, bool, bool, String, String);

fn list_item(row: PoemListRow) -> PoemSummary {
    let (title, slug, poet_name, poet_slug, has_avatar, is_anonymous, meter_name, meter_slug) = row;
    PoemSummary {
        title,
        slug,
        poet: PoetBrief {
            name: poet_name,
            slug: poet_slug,
            has_avatar,
            is_anonymous,
        },
        meter: Term {
            name: meter_name,
            slug: meter_slug,
        },
        era: None,
    }
}

type RelatedRow = (
    String,
    String,
    String,
    String,
    bool,
    bool,
    String,
    String,
    String,
    String,
);

fn related_item(row: RelatedRow) -> PoemSummary {
    let (
        title,
        slug,
        poet_name,
        poet_slug,
        has_avatar,
        is_anonymous,
        meter_name,
        meter_slug,
        era_name,
        era_slug,
    ) = row;
    PoemSummary {
        title,
        slug,
        poet: PoetBrief {
            name: poet_name,
            slug: poet_slug,
            has_avatar,
            is_anonymous,
        },
        meter: Term {
            name: meter_name,
            slug: meter_slug,
        },
        era: Some(Term {
            name: era_name,
            slug: era_slug,
        }),
    }
}

type DetailRow = (
    i32,
    i32,
    Option<i32>,
    String,
    i32,
    String,
    String,
    bool,
    bool,
    String,
    String,
    String,
    String,
    String,
    String,
    String,
    String,
    String,
    String,
    Option<String>,
);

fn total_of<T: Into<i64>>(counts: Vec<Option<T>>) -> Result<i32, StoreError> {
    let total = counts
        .into_iter()
        .flatten()
        .map(Into::into)
        .try_fold(0_i64, i64::checked_add)
        .ok_or_else(|| StoreError::Database("poem total overflowed".to_string()))?;
    int(total)
}

struct FilterIds {
    filter: Filter,
    ids: Vec<i32>,
}

async fn ids_for(
    mut conn: &AsyncPgConnection,
    filter: Filter,
    slugs: &[String],
) -> QueryResult<FilterIds> {
    let ids = match filter {
        Filter::Poet => {
            poets::table
                .filter(poets::slug.eq_any(slugs))
                .select(poets::id)
                .load::<i32>(&mut conn)
                .await?
        }
        Filter::Era => {
            eras::table
                .filter(eras::slug.eq_any(slugs))
                .select(eras::id)
                .load::<i32>(&mut conn)
                .await?
        }
        Filter::Meter => {
            meters::table
                .filter(meters::slug.eq_any(slugs))
                .select(meters::id)
                .load::<i32>(&mut conn)
                .await?
        }
        Filter::Theme => {
            themes::table
                .filter(themes::slug.eq_any(slugs))
                .select(themes::id)
                .load::<i32>(&mut conn)
                .await?
        }
        Filter::Rhyme => {
            rhymes::table
                .filter(rhymes::slug.eq_any(slugs))
                .select(rhymes::id)
                .load::<i32>(&mut conn)
                .await?
        }
        Filter::Collection => {
            collections::table
                .filter(collections::slug.eq_any(slugs))
                .select(collections::id)
                .load::<i32>(&mut conn)
                .await?
        }
    };
    Ok(FilterIds { filter, ids })
}

async fn resolve_ids(
    conn: &AsyncPgConnection,
    poem_filters: &PoemFilters,
) -> QueryResult<Vec<FilterIds>> {
    try_join_all(
        Filter::ALL
            .into_iter()
            .filter(|filter| !poem_filters.values(*filter).is_empty())
            .map(|filter| ids_for(conn, filter, poem_filters.values(filter))),
    )
    .await
}

type Condition = Box<dyn BoxableExpression<poems::table, Pg, SqlType = Bool>>;

fn shown() -> Condition {
    Box::new(
        poems::recension_of_id
            .is_null()
            .and(poems::is_hidden.eq(false)),
    )
}

fn matching(filter: &FilterIds) -> Condition {
    match (filter.filter, filter.ids.as_slice()) {
        (Filter::Poet, [id]) => Box::new(poems::poet_id.eq(*id)),
        (Filter::Poet, ids) => Box::new(poems::poet_id.eq_any(ids.to_vec())),
        (Filter::Era, [id]) => Box::new(poems::era_id.eq(*id)),
        (Filter::Era, ids) => Box::new(poems::era_id.eq_any(ids.to_vec())),
        (Filter::Meter, [id]) => Box::new(poems::meter_id.eq(*id)),
        (Filter::Meter, ids) => Box::new(poems::meter_id.eq_any(ids.to_vec())),
        (Filter::Theme, [id]) => Box::new(poems::theme_id.eq(*id)),
        (Filter::Theme, ids) => Box::new(poems::theme_id.eq_any(ids.to_vec())),
        (Filter::Rhyme, [id]) => Box::new(poems::rhyme_id.eq(*id)),
        (Filter::Rhyme, ids) => Box::new(poems::rhyme_id.eq_any(ids.to_vec())),
        (Filter::Collection, [id]) => Box::new(poems::collection_id.assume_not_null().eq(*id)),
        (Filter::Collection, ids) => {
            Box::new(poems::collection_id.assume_not_null().eq_any(ids.to_vec()))
        }
    }
}

fn page_ids(
    filters: &[FilterIds],
    cursor: Option<&Cursor<i32>>,
    page_size: u32,
) -> poems::BoxedQuery<'static, Pg, Integer> {
    let mut query = poems::table.select(poems::id).filter(shown()).into_boxed();
    for filter in filters {
        query = query.filter(matching(filter));
    }
    let query = match cursor {
        None => query.order(poems::id.asc()),
        Some(Cursor::After(id)) => query.filter(poems::id.gt(*id)).order(poems::id.asc()),
        Some(Cursor::Before(id)) => query.filter(poems::id.lt(*id)).order(poems::id.desc()),
    };
    query.limit(pagination::fetch_limit(page_size))
}

async fn page_rows(
    mut conn: &AsyncPgConnection,
    filters: &[FilterIds],
    cursor: Option<&Cursor<i32>>,
    page_size: u32,
) -> Result<Vec<(i32, PoemListRow)>, StoreError> {
    let rows = poems::table
        .inner_join(poets::table.on(poets::id.eq(poems::poet_id)))
        .inner_join(meters::table.on(meters::id.eq(poems::meter_id)))
        .filter(poems::id.eq_any(page_ids(filters, cursor, page_size)))
        .select((
            poems::id,
            (
                poems::title,
                poems::slug,
                poets::name,
                poets::slug,
                poets::has_avatar,
                poets::is_anonymous,
                meters::name,
                meters::slug,
            ),
        ))
        .into_boxed();
    let rows = if cursor.is_some_and(Cursor::is_before) {
        rows.order(poems::id.desc())
    } else {
        rows.order(poems::id.asc())
    };
    Ok(Uncached(rows).load::<(i32, PoemListRow)>(&mut conn).await?)
}

async fn stats_total(mut conn: &AsyncPgConnection, filter: &FilterIds) -> Result<i32, StoreError> {
    let ids = &filter.ids;
    match filter.filter {
        Filter::Poet => total_of(
            poet_stats::table
                .filter(poet_stats::id.eq_any(ids))
                .select(poet_stats::poems_count)
                .load::<Option<i64>>(&mut conn)
                .await?,
        ),
        Filter::Era => total_of(
            era_stats::table
                .filter(era_stats::id.eq_any(ids))
                .select(era_stats::poems_count)
                .load::<Option<i64>>(&mut conn)
                .await?,
        ),
        Filter::Meter => total_of(
            meter_stats::table
                .filter(meter_stats::id.eq_any(ids))
                .select(meter_stats::poems_count)
                .load::<Option<i64>>(&mut conn)
                .await?,
        ),
        Filter::Theme => total_of(
            theme_stats::table
                .filter(theme_stats::id.eq_any(ids))
                .select(theme_stats::poems_count)
                .load::<Option<i64>>(&mut conn)
                .await?,
        ),
        Filter::Rhyme => total_of(
            rhyme_stats::table
                .filter(rhyme_stats::id.eq_any(ids))
                .select(rhyme_stats::poems_count)
                .load::<Option<i32>>(&mut conn)
                .await?,
        ),
        Filter::Collection => total_of(
            collection_stats::table
                .filter(collection_stats::id.eq_any(ids))
                .select(collection_stats::poems_count)
                .load::<Option<i64>>(&mut conn)
                .await?,
        ),
    }
}

async fn total(mut conn: &AsyncPgConnection, filters: &[FilterIds]) -> Result<i32, StoreError> {
    match filters {
        [] => total_of(
            meter_stats::table
                .select(meter_stats::poems_count)
                .load::<Option<i64>>(&mut conn)
                .await?,
        ),
        [only] => stats_total(conn, only).await,
        several => {
            let mut query = poems::table
                .select(count_star())
                .filter(shown())
                .into_boxed();
            for filter in several {
                query = query.filter(matching(filter));
            }
            int(Uncached(query).get_result::<i64>(&mut conn).await?)
        }
    }
}

async fn grouped_counts(
    mut conn: &AsyncPgConnection,
    counted: Filter,
    filters: &[FilterIds],
) -> QueryResult<Vec<(i32, i64)>> {
    let others = filters.iter().filter(|filter| filter.filter != counted);
    match counted {
        Filter::Meter => {
            let mut query = poems::table
                .group_by(poems::meter_id)
                .select((poems::meter_id, count_star()))
                .filter(shown())
                .into_boxed();
            for filter in others {
                query = query.filter(matching(filter));
            }
            Uncached(query).load(&mut conn).await
        }
        Filter::Rhyme => {
            let mut query = poems::table
                .group_by(poems::rhyme_id)
                .select((poems::rhyme_id, count_star()))
                .filter(shown())
                .into_boxed();
            for filter in others {
                query = query.filter(matching(filter));
            }
            Uncached(query).load(&mut conn).await
        }
        Filter::Theme => {
            let mut query = poems::table
                .group_by(poems::theme_id)
                .select((poems::theme_id, count_star()))
                .filter(shown())
                .into_boxed();
            for filter in others {
                query = query.filter(matching(filter));
            }
            Uncached(query).load(&mut conn).await
        }
        Filter::Poet | Filter::Era | Filter::Collection => Ok(Vec::new()),
    }
}

async fn named_terms(
    mut conn: &AsyncPgConnection,
    counted: Filter,
) -> QueryResult<Vec<(i32, String, String)>> {
    match counted {
        Filter::Meter => {
            meters::table
                .order(meters::name.asc())
                .select((meters::id, meters::name, meters::slug))
                .load(&mut conn)
                .await
        }
        Filter::Rhyme => {
            rhymes::table
                .order(rhymes::name.asc())
                .select((rhymes::id, rhymes::name, rhymes::slug))
                .load(&mut conn)
                .await
        }
        Filter::Theme => {
            themes::table
                .order(themes::name.asc())
                .select((themes::id, themes::name, themes::slug))
                .load(&mut conn)
                .await
        }
        Filter::Poet | Filter::Era | Filter::Collection => Ok(Vec::new()),
    }
}

async fn term_counts(
    conn: &AsyncPgConnection,
    counted: Filter,
    filters: &[FilterIds],
) -> Result<Vec<TermStats>, StoreError> {
    let (counts, terms) = tokio::try_join!(
        grouped_counts(conn, counted, filters),
        named_terms(conn, counted)
    )?;
    let count_of: HashMap<i32, i64> = counts.into_iter().collect();
    terms
        .into_iter()
        .map(|(id, name, slug)| {
            Ok(TermStats {
                name,
                slug,
                poem_count: int(count_of.get(&id).copied().unwrap_or(0))?,
                poet_count: None,
                translation: None,
            })
        })
        .collect()
}

async fn poet_is_shown(mut conn: &AsyncPgConnection, slugs: &[String]) -> QueryResult<bool> {
    diesel::select(exists(
        poets::table
            .filter(poets::slug.eq_any(slugs))
            .filter(poets::is_hidden.eq(false)),
    ))
    .get_result::<bool>(&mut conn)
    .await
}

fn neighbour(
    poet_id: i32,
    id: i32,
    before: bool,
) -> poems::BoxedQuery<'static, Pg, (Integer, diesel::sql_types::Text, diesel::sql_types::Text)> {
    let query = poems::table
        .select((poems::id, poems::title, poems::slug))
        .filter(poems::poet_id.eq(poet_id))
        .filter(shown())
        .into_boxed();
    if before {
        query
            .filter(poems::id.lt(id))
            .order(poems::id.desc())
            .limit(1)
    } else {
        query
            .filter(poems::id.gt(id))
            .order(poems::id.asc())
            .limit(1)
    }
}

async fn neighbours(
    mut conn: &AsyncPgConnection,
    poet_id: i32,
    id: i32,
) -> QueryResult<(Option<PoemLink>, Option<PoemLink>)> {
    let rows = neighbour(poet_id, id, true)
        .union_all(neighbour(poet_id, id, false))
        .load::<(i32, String, String)>(&mut conn)
        .await?;
    let pick = |before: bool| {
        rows.iter()
            .find(|(other, _, _)| (*other < id) == before)
            .map(|(_, title, slug)| PoemLink {
                title: title.clone(),
                slug: slug.clone(),
            })
    };
    Ok((pick(true), pick(false)))
}

async fn verses_of(mut conn: &AsyncPgConnection, id: i32) -> QueryResult<Vec<String>> {
    poem_verses::table
        .inner_join(verses::table)
        .filter(poem_verses::poem_id.eq(id))
        .order(poem_verses::position.asc())
        .select(verses::content)
        .load(&mut conn)
        .await
}

async fn recensions_of(
    mut conn: &AsyncPgConnection,
    id: i32,
    root: i32,
) -> QueryResult<Vec<(i32, String, String, i32, Option<String>)>> {
    poems::table
        .filter(poems::id.ne(id))
        .filter(poems::id.eq(root).or(poems::recension_of_id.eq(root)))
        .order((poems::recension_of_id.is_not_null().asc(), poems::id.asc()))
        .select((
            poems::id,
            poems::title,
            poems::slug,
            poems::verse_count,
            poems::source,
        ))
        .load(&mut conn)
        .await
}

async fn related_of(mut conn: &AsyncPgConnection, id: i32) -> QueryResult<Vec<PoemSummary>> {
    Ok(poem_relations::table
        .inner_join(poems::table.on(poems::id.eq(poem_relations::related_id)))
        .inner_join(poets::table.on(poets::id.eq(poems::poet_id)))
        .inner_join(eras::table.on(eras::id.eq(poets::era_id)))
        .inner_join(meters::table.on(meters::id.eq(poems::meter_id)))
        .filter(poem_relations::poem_id.eq(id))
        .order(poem_relations::rank.asc())
        .select((
            poems::title,
            poems::slug,
            poets::name,
            poets::slug,
            poets::has_avatar,
            poets::is_anonymous,
            meters::name,
            meters::slug,
            eras::name,
            eras::slug,
        ))
        .load::<RelatedRow>(&mut conn)
        .await?
        .into_iter()
        .map(related_item)
        .collect())
}

#[diesel::declare_sql_function]
extern "SQL" {
    fn random_poem_json() -> Nullable<Json>;
}

#[derive(Deserialize)]
struct RandomRow {
    poet_name: String,
    lines: Vec<String>,
    slug: String,
}

#[async_trait]
impl PoemRepository for PgPoems {
    async fn count(&self) -> Result<i32, StoreError> {
        let mut conn = self.pool.get().await?;
        total_of(
            meter_stats::table
                .select(meter_stats::poems_count)
                .load::<Option<i64>>(&mut conn)
                .await?,
        )
    }

    async fn list_slugs(
        &self,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Page<String, i32>, StoreError> {
        let mut conn = self.pool.get().await?;
        let query = poems::table
            .filter(poems::recension_of_id.is_null())
            .filter(poems::is_hidden.eq(false))
            .select((poems::id, poems::slug))
            .limit(pagination::fetch_limit(page_size))
            .into_boxed();
        let query = match cursor {
            None => query.order(poems::id.asc()),
            Some(Cursor::After(id)) => query.filter(poems::id.gt(*id)).order(poems::id.asc()),
            Some(Cursor::Before(id)) => query.filter(poems::id.lt(*id)).order(poems::id.desc()),
        };
        let rows = query.load::<(i32, String)>(&mut conn).await?;
        Ok(pagination::build_page(rows, cursor, page_size, |(id, _)| *id).map(|(_, slug)| slug))
    }

    async fn list(
        &self,
        poem_filters: &PoemFilters,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<(Page<PoemSummary, i32>, i32), StoreError> {
        let pooled = self.pool.get().await?;
        let conn: &AsyncPgConnection = &pooled;
        let filters = resolve_ids(conn, poem_filters).await?;
        if filters.iter().any(|filter| filter.ids.is_empty()) {
            return Ok((Page::empty(), 0));
        }
        let (rows, total) = tokio::try_join!(
            page_rows(conn, &filters, cursor, page_size),
            total(conn, &filters)
        )?;
        let page = pagination::build_page(rows, cursor, page_size, |(id, _)| *id);
        Ok((page.map(|(_, row)| list_item(row)), total))
    }

    async fn facet_counts(&self, poem_filters: &PoemFilters) -> Result<Option<Facets>, StoreError> {
        let pooled = self.pool.get().await?;
        let conn: &AsyncPgConnection = &pooled;
        let (is_shown, filters) = tokio::try_join!(
            poet_is_shown(conn, &poem_filters.poets),
            resolve_ids(conn, poem_filters)
        )?;
        if !is_shown {
            return Ok(None);
        }
        let (meters, rhymes, themes) = tokio::try_join!(
            term_counts(conn, Filter::Meter, &filters),
            term_counts(conn, Filter::Rhyme, &filters),
            term_counts(conn, Filter::Theme, &filters),
        )?;
        Ok(Some(Facets {
            meters,
            rhymes,
            themes,
        }))
    }

    async fn find(&self, slug: &str) -> Result<Option<PoemRecord>, StoreError> {
        let pooled = self.pool.get().await?;
        let conn: &AsyncPgConnection = &pooled;
        let mut main = conn;
        let Some(row) = poems::table
            .inner_join(poets::table.on(poets::id.eq(poems::poet_id)))
            .inner_join(eras::table.on(eras::id.eq(poets::era_id)))
            .inner_join(meters::table.on(meters::id.eq(poems::meter_id)))
            .inner_join(themes::table.on(themes::id.eq(poems::theme_id)))
            .inner_join(rhymes::table.on(rhymes::id.eq(poems::rhyme_id)))
            .inner_join(poem_types::table.on(poem_types::id.eq(poems::poem_type_id)))
            .filter(poems::slug.eq(slug))
            .filter(poems::is_hidden.eq(false))
            .select((
                poems::id,
                poems::poet_id,
                poems::recension_of_id,
                poems::title,
                poems::verse_count,
                poets::name,
                poets::slug,
                poets::has_avatar,
                poets::is_anonymous,
                meters::name,
                meters::slug,
                themes::name,
                themes::slug,
                eras::name,
                eras::slug,
                rhymes::name,
                rhymes::slug,
                poem_types::name,
                poem_types::slug,
                poems::source,
            ))
            .first::<DetailRow>(&mut main)
            .await
            .optional()?
        else {
            return Ok(None);
        };
        let (
            id,
            poet_id,
            recension_of_id,
            title,
            verse_count,
            poet_name,
            poet_slug,
            poet_has_avatar,
            poet_is_anonymous,
            meter_name,
            meter_slug,
            theme_name,
            theme_slug,
            era_name,
            era_slug,
            rhyme_name,
            rhyme_slug,
            poem_type_name,
            poem_type_slug,
            source,
        ) = row;

        let (lines, (prev, next), family, related) = tokio::try_join!(
            verses_of(conn, id),
            neighbours(conn, poet_id, id),
            recensions_of(conn, id, recension_of_id.unwrap_or(id)),
            related_of(conn, id),
        )?;
        Ok(Some(PoemRecord {
            title,
            verse_count,
            source,
            recension_of_id,
            poet: PoetBrief {
                name: poet_name,
                slug: poet_slug,
                has_avatar: poet_has_avatar,
                is_anonymous: poet_is_anonymous,
            },
            era: Term {
                name: era_name,
                slug: era_slug,
            },
            meter: Term {
                name: meter_name,
                slug: meter_slug,
            },
            theme: Term {
                name: theme_name,
                slug: theme_slug,
            },
            rhyme: Term {
                name: rhyme_name,
                slug: rhyme_slug,
            },
            poem_type: Term {
                name: poem_type_name,
                slug: poem_type_slug,
            },
            lines,
            prev,
            next,
            family: family
                .into_iter()
                .map(|(id, title, slug, verse_count, source)| Recension {
                    id,
                    title,
                    slug,
                    verse_count,
                    source,
                })
                .collect(),
            related,
        }))
    }

    async fn alias_target(&self, slug: &str) -> Result<Option<String>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(poem_aliases::table
            .inner_join(poems::table)
            .filter(poem_aliases::slug.eq(slug))
            .filter(poems::is_hidden.eq(false))
            .select(poems::slug)
            .first::<String>(&mut conn)
            .await
            .optional()?)
    }

    async fn random(&self) -> Result<Option<RandomPoem>, StoreError> {
        let mut conn = self.pool.get().await?;
        diesel::select(random_poem_json())
            .get_result::<Option<serde_json::Value>>(&mut conn)
            .await?
            .map(|payload| {
                serde_json::from_value::<RandomRow>(payload)
                    .map(|row| RandomPoem {
                        poet_name: row.poet_name,
                        lines: row.lines,
                        slug: row.slug,
                    })
                    .map_err(|error| StoreError::Database(error.to_string()))
            })
            .transpose()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(filter: Filter, ids: &[i32]) -> FilterIds {
        FilterIds {
            filter,
            ids: ids.to_vec(),
        }
    }

    fn page_sql(filters: &[FilterIds]) -> String {
        diesel::debug_query::<Pg, _>(&page_ids(filters, Some(&Cursor::After(9)), 30)).to_string()
    }

    #[test]
    fn one_id_is_matched_as_a_scalar_so_the_planner_walks_the_filter_index() {
        let sql = page_sql(&[ids(Filter::Meter, &[5])]);
        assert!(sql.contains(r#""poems"."meter_id" = $2"#), "{sql}");
        assert!(!sql.contains("ANY"), "{sql}");
    }

    #[test]
    fn several_ids_are_matched_as_a_set() {
        let sql = page_sql(&[ids(Filter::Meter, &[5, 9])]);
        assert!(sql.contains(r#""poems"."meter_id" = ANY($2)"#), "{sql}");
    }
}
