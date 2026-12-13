use std::collections::{BTreeMap, BTreeSet, HashMap};

use async_trait::async_trait;
use diesel::dsl;
use diesel::dsl::count_star;
use diesel::pg::Pg;
use diesel::prelude::*;
use diesel::sql_types::Bool;
use diesel_async::{AsyncPgConnection, RunQueryDsl};

use crate::db::corpus::{
    collection_translations, collections, era_translations, eras, feeling_branch_verses,
    feeling_translations, feelings, meter_translations, meters, poem_translation_verses,
    poem_translations, poem_type_translations, poem_types, poems, poet_translations, poets,
    rhyme_translations, rhymes, theme_translations, themes, word_ending_translations,
    word_ending_words, word_endings, word_glosses,
};
use crate::db::{PgPool, int};
use crate::domain::StoreError;
use crate::domain::paging::{self, Cursor, Slice};
use crate::domain::translations::{
    EndingText, GlossedWord, Label, LocaleCounts, PageKind, PoemFilter, PoemText, PoetText,
    SlugLocales, TermKind, TermText, TranslatedEnding, TranslatedFeeling, TranslatedPoem,
    TranslatedPoemItem, TranslatedPoet, TranslatedPoetItem, TranslatedTerm, TranslatedVerse,
    TranslationRepository,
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
type PoemPredicate<'a> = Box<dyn BoxableExpression<poems::table, Pg, SqlType = Bool> + 'a>;
type PoetPredicate<'a> = Box<dyn BoxableExpression<poets::table, Pg, SqlType = Bool> + 'a>;

#[dsl::auto_type(no_type_alias)]
fn shown_poem<'a>(locale: &'a str) -> _ {
    let translated: dsl::Select<
        dsl::Filter<poem_translations::table, dsl::Eq<poem_translations::locale, &'a str>>,
        poem_translations::poem_id,
    > = poem_translations::table
        .filter(poem_translations::locale.eq(locale))
        .select(poem_translations::poem_id);
    let named: dsl::Select<
        dsl::Filter<poet_translations::table, dsl::Eq<poet_translations::locale, &'a str>>,
        poet_translations::poet_id,
    > = poet_translations::table
        .filter(poet_translations::locale.eq(locale))
        .select(poet_translations::poet_id);
    poems::is_hidden
        .eq(false)
        .and(poems::recension_of_id.is_null())
        .and(poems::id.eq_any(translated))
        .and(poems::poet_id.eq_any(named))
}

fn shown_poet(locale: &str) -> PoetPredicate<'_> {
    Box::new(
        poets::is_hidden
            .eq(false)
            .and(
                poets::id.eq_any(
                    poet_translations::table
                        .filter(poet_translations::locale.eq(locale))
                        .select(poet_translations::poet_id),
                ),
            )
            .and(
                poets::id
                    .eq_any(
                        poet_translations::table
                            .filter(poet_translations::locale.eq(locale))
                            .filter(poet_translations::bio.is_not_null())
                            .select(poet_translations::poet_id),
                    )
                    .or(dsl::exists(
                        poems::table
                            .filter(poems::poet_id.eq(poets::id))
                            .filter(shown_poem(locale)),
                    )),
            ),
    )
}

fn filtered_poem<'a>(locale: &'a str, filter: &'a PoemFilter) -> PoemPredicate<'a> {
    let mut predicate: PoemPredicate<'a> = Box::new(shown_poem(locale));
    if let Some(slug) = &filter.poet {
        predicate = Box::new(predicate.and(
            poems::poet_id.eq_any(poets::table.filter(poets::slug.eq(slug)).select(poets::id)),
        ));
    }
    if let Some(slug) = &filter.meter {
        predicate = Box::new(
            predicate.and(
                poems::meter_id.eq_any(
                    meters::table
                        .filter(meters::slug.eq(slug))
                        .select(meters::id),
                ),
            ),
        );
    }
    if let Some(slug) = &filter.rhyme {
        predicate = Box::new(
            predicate.and(
                poems::rhyme_id.eq_any(
                    rhymes::table
                        .filter(rhymes::slug.eq(slug))
                        .select(rhymes::id),
                ),
            ),
        );
    }
    if let Some(slug) = &filter.theme {
        predicate = Box::new(
            predicate.and(
                poems::theme_id.eq_any(
                    themes::table
                        .filter(themes::slug.eq(slug))
                        .select(themes::id),
                ),
            ),
        );
    }
    if let Some(slug) = &filter.collection {
        predicate = Box::new(
            predicate.and(
                poems::collection_id.assume_not_null().eq_any(
                    collections::table
                        .filter(collections::slug.eq(slug))
                        .select(collections::id),
                ),
            ),
        );
    }
    predicate
}

fn count(value: i64) -> Result<u32, StoreError> {
    Ok(int(value)?.cast_unsigned())
}

async fn ids_page<'a>(
    conn: &mut Conn,
    predicate: PoemPredicate<'a>,
    cursor: Option<&Cursor<i32>>,
    page_size: u32,
) -> QueryResult<Vec<i32>> {
    let query = poems::table
        .filter(predicate)
        .select(poems::id)
        .limit(paging::fetch_limit(page_size))
        .into_boxed();
    let query = match cursor {
        Some(Cursor::After(id)) => query.filter(poems::id.gt(*id)).order(poems::id.asc()),
        Some(Cursor::Before(id)) => query.filter(poems::id.lt(*id)).order(poems::id.desc()),
        None => query.order(poems::id.asc()),
    };
    query.load::<i32>(conn).await
}

async fn translation_locales(conn: &mut Conn) -> QueryResult<BTreeSet<String>> {
    let mut locales = BTreeSet::new();
    locales.extend(
        poem_translations::table
            .select(poem_translations::locale)
            .distinct()
            .load::<String>(conn)
            .await?,
    );
    locales.extend(
        poet_translations::table
            .select(poet_translations::locale)
            .distinct()
            .load::<String>(conn)
            .await?,
    );
    locales.extend(
        feeling_translations::table
            .select(feeling_translations::locale)
            .distinct()
            .load::<String>(conn)
            .await?,
    );
    locales.extend(
        word_ending_translations::table
            .select(word_ending_translations::locale)
            .distinct()
            .load::<String>(conn)
            .await?,
    );
    Ok(locales)
}

async fn poem_locales(conn: &mut Conn, ids: &[i32]) -> QueryResult<HashMap<i32, Vec<String>>> {
    let candidates: BTreeSet<String> = poem_translations::table
        .filter(poem_translations::poem_id.eq_any(ids))
        .select(poem_translations::locale)
        .distinct()
        .load::<String>(conn)
        .await?
        .into_iter()
        .collect();
    let mut found: HashMap<i32, Vec<String>> = HashMap::new();
    for locale in candidates {
        let shown = poems::table
            .filter(poems::id.eq_any(ids))
            .filter(shown_poem(&locale))
            .select(poems::id)
            .load::<i32>(conn)
            .await?;
        for id in shown {
            found.entry(id).or_default().push(locale.clone());
        }
    }
    Ok(found)
}

async fn poet_locales(conn: &mut Conn, ids: &[i32]) -> QueryResult<HashMap<i32, Vec<String>>> {
    let candidates: BTreeSet<String> = poet_translations::table
        .filter(poet_translations::poet_id.eq_any(ids))
        .select(poet_translations::locale)
        .distinct()
        .load::<String>(conn)
        .await?
        .into_iter()
        .collect();
    let mut found: HashMap<i32, Vec<String>> = HashMap::new();
    for locale in candidates {
        let shown = poets::table
            .filter(poets::id.eq_any(ids))
            .filter(shown_poet(&locale))
            .select(poets::id)
            .load::<i32>(conn)
            .await?;
        for id in shown {
            found.entry(id).or_default().push(locale.clone());
        }
    }
    Ok(found)
}

async fn poem_titles(
    conn: &mut Conn,
    locale: &str,
    ids: &[i32],
) -> QueryResult<HashMap<i32, (String, String, i32)>> {
    Ok(poem_translations::table
        .inner_join(poems::table)
        .filter(poem_translations::locale.eq(locale))
        .filter(poem_translations::poem_id.eq_any(ids))
        .select((
            poem_translations::poem_id,
            poems::slug,
            poem_translations::title,
            poems::poet_id,
        ))
        .load::<(i32, String, String, i32)>(conn)
        .await?
        .into_iter()
        .map(|(id, slug, title, poet_id)| (id, (slug, title, poet_id)))
        .collect())
}

async fn poet_labels(
    conn: &mut Conn,
    locale: &str,
    ids: &[i32],
) -> QueryResult<HashMap<i32, Label>> {
    Ok(poet_translations::table
        .inner_join(poets::table)
        .filter(poet_translations::locale.eq(locale))
        .filter(poet_translations::poet_id.eq_any(ids))
        .select((poets::id, poets::slug, poet_translations::name))
        .load::<(i32, String, String)>(conn)
        .await?
        .into_iter()
        .map(|(id, slug, name)| (id, Label { slug, name }))
        .collect())
}

struct TermRow {
    id: i64,
    slug: String,
    original_name: String,
    name: String,
    description: Option<String>,
}

type TermTuple<Id> = (Id, String, String, String, Option<String>);

fn term_row<Id: Into<i64>>((id, slug, original_name, name, description): TermTuple<Id>) -> TermRow {
    TermRow {
        id: id.into(),
        slug,
        original_name,
        name,
        description,
    }
}

async fn term_rows(conn: &mut Conn, locale: &str, kind: TermKind) -> QueryResult<Vec<TermRow>> {
    let rows = match kind {
        TermKind::Eras => eras::table
            .inner_join(era_translations::table)
            .filter(era_translations::locale.eq(locale))
            .select((
                eras::id,
                eras::slug,
                eras::name,
                era_translations::name,
                era_translations::description,
            ))
            .order(eras::sort_order.asc())
            .load::<TermTuple<i32>>(conn)
            .await?
            .into_iter()
            .map(term_row)
            .collect(),
        TermKind::Meters => meters::table
            .inner_join(meter_translations::table)
            .filter(meter_translations::locale.eq(locale))
            .select((
                meters::id,
                meters::slug,
                meters::name,
                meter_translations::name,
                meter_translations::description,
            ))
            .order(meters::id.asc())
            .load::<TermTuple<i32>>(conn)
            .await?
            .into_iter()
            .map(term_row)
            .collect(),
        TermKind::Rhymes => rhymes::table
            .inner_join(rhyme_translations::table)
            .filter(rhyme_translations::locale.eq(locale))
            .select((
                rhymes::id,
                rhymes::slug,
                rhymes::name,
                rhyme_translations::name,
                rhyme_translations::description,
            ))
            .order(rhymes::id.asc())
            .load::<TermTuple<i32>>(conn)
            .await?
            .into_iter()
            .map(term_row)
            .collect(),
        TermKind::Themes => themes::table
            .inner_join(theme_translations::table)
            .filter(theme_translations::locale.eq(locale))
            .select((
                themes::id,
                themes::slug,
                themes::name,
                theme_translations::name,
                theme_translations::description,
            ))
            .order(themes::id.asc())
            .load::<TermTuple<i32>>(conn)
            .await?
            .into_iter()
            .map(term_row)
            .collect(),
        TermKind::Collections => collections::table
            .inner_join(collection_translations::table)
            .filter(collection_translations::locale.eq(locale))
            .select((
                collections::id,
                collections::slug,
                collections::name,
                collection_translations::name,
                collection_translations::description,
            ))
            .order(collections::id.asc())
            .load::<TermTuple<i32>>(conn)
            .await?
            .into_iter()
            .map(term_row)
            .collect(),
        TermKind::PoemTypes => poem_types::table
            .inner_join(poem_type_translations::table)
            .filter(poem_type_translations::locale.eq(locale))
            .select((
                poem_types::id,
                poem_types::slug,
                poem_types::name,
                poem_type_translations::name,
                poem_type_translations::description,
            ))
            .order(poem_types::id.asc())
            .load::<TermTuple<i64>>(conn)
            .await?
            .into_iter()
            .map(term_row)
            .collect(),
    };
    Ok(rows)
}

async fn term_poem_counts(
    conn: &mut Conn,
    locale: &str,
    kind: TermKind,
) -> QueryResult<HashMap<i64, i64>> {
    let shown = poems::table.filter(shown_poem(locale));
    let rows: Vec<(i64, i64)> = match kind {
        TermKind::Eras => shown
            .group_by(poems::era_id)
            .select((poems::era_id, count_star()))
            .load::<(i32, i64)>(conn)
            .await?
            .into_iter()
            .map(|(id, n)| (i64::from(id), n))
            .collect(),
        TermKind::Meters => shown
            .group_by(poems::meter_id)
            .select((poems::meter_id, count_star()))
            .load::<(i32, i64)>(conn)
            .await?
            .into_iter()
            .map(|(id, n)| (i64::from(id), n))
            .collect(),
        TermKind::Rhymes => shown
            .group_by(poems::rhyme_id)
            .select((poems::rhyme_id, count_star()))
            .load::<(i32, i64)>(conn)
            .await?
            .into_iter()
            .map(|(id, n)| (i64::from(id), n))
            .collect(),
        TermKind::Themes => shown
            .group_by(poems::theme_id)
            .select((poems::theme_id, count_star()))
            .load::<(i32, i64)>(conn)
            .await?
            .into_iter()
            .map(|(id, n)| (i64::from(id), n))
            .collect(),
        TermKind::Collections => shown
            .filter(poems::collection_id.is_not_null())
            .group_by(poems::collection_id)
            .select((poems::collection_id, count_star()))
            .load::<(Option<i32>, i64)>(conn)
            .await?
            .into_iter()
            .filter_map(|(id, n)| id.map(|id| (i64::from(id), n)))
            .collect(),
        TermKind::PoemTypes => {
            shown
                .group_by(poems::poem_type_id)
                .select((poems::poem_type_id, count_star()))
                .load::<(i64, i64)>(conn)
                .await?
        }
    };
    Ok(rows.into_iter().collect())
}

async fn term_locale_candidates(conn: &mut Conn, kind: TermKind) -> QueryResult<Vec<String>> {
    match kind {
        TermKind::Eras => {
            era_translations::table
                .select(era_translations::locale)
                .distinct()
                .load(conn)
                .await
        }
        TermKind::Meters => {
            meter_translations::table
                .select(meter_translations::locale)
                .distinct()
                .load(conn)
                .await
        }
        TermKind::Rhymes => {
            rhyme_translations::table
                .select(rhyme_translations::locale)
                .distinct()
                .load(conn)
                .await
        }
        TermKind::Themes => {
            theme_translations::table
                .select(theme_translations::locale)
                .distinct()
                .load(conn)
                .await
        }
        TermKind::Collections => {
            collection_translations::table
                .select(collection_translations::locale)
                .distinct()
                .load(conn)
                .await
        }
        TermKind::PoemTypes => {
            poem_type_translations::table
                .select(poem_type_translations::locale)
                .distinct()
                .load(conn)
                .await
        }
    }
}

async fn term_pages(
    conn: &mut Conn,
    locale: &str,
    kind: TermKind,
) -> Result<Vec<(i64, TranslatedTerm)>, StoreError> {
    let rows = term_rows(conn, locale, kind).await?;
    let counts = term_poem_counts(conn, locale, kind).await?;
    rows.into_iter()
        .filter_map(|row| {
            counts.get(&row.id).map(|&poems_count| {
                Ok((
                    row.id,
                    TranslatedTerm {
                        slug: row.slug,
                        name: row.name,
                        description: row.description,
                        poems_count: count(poems_count)?,
                        original_name: row.original_name,
                        locales: Vec::new(),
                    },
                ))
            })
        })
        .collect()
}

async fn terms_with_locales(
    conn: &mut Conn,
    locale: &str,
    kind: TermKind,
) -> Result<Vec<TranslatedTerm>, StoreError> {
    let mut by_id: HashMap<i64, Vec<String>> = HashMap::new();
    let mut wanted = Vec::new();
    for candidate in term_locale_candidates(conn, kind).await? {
        let pages = term_pages(conn, &candidate, kind).await?;
        for (id, _) in &pages {
            by_id.entry(*id).or_default().push(candidate.clone());
        }
        if candidate == locale {
            wanted = pages;
        }
    }
    Ok(wanted
        .into_iter()
        .map(|(id, mut term)| {
            term.locales = sorted(by_id.remove(&id).unwrap_or_default());
            term
        })
        .collect())
}

async fn term_label(
    conn: &mut Conn,
    locale: &str,
    kind: TermKind,
    id: i64,
) -> Result<Option<Label>, StoreError> {
    Ok(term_rows(conn, locale, kind)
        .await?
        .into_iter()
        .find(|row| row.id == id)
        .map(|row| Label {
            slug: row.slug,
            name: row.name,
        }))
}

async fn feeling_pages(
    conn: &mut Conn,
    locale: &str,
) -> Result<Vec<TranslatedFeeling>, StoreError> {
    let slugs: HashMap<i32, String> = feelings::table
        .select((feelings::id, feelings::slug))
        .load::<(i32, String)>(conn)
        .await?
        .into_iter()
        .collect();
    let rows = feelings::table
        .inner_join(feeling_translations::table)
        .filter(feeling_translations::locale.eq(locale))
        .select((
            feelings::id,
            feelings::parent_id,
            feelings::slug,
            feelings::name,
            feeling_translations::name,
            feeling_translations::description,
        ))
        .order(feelings::sort_order.asc())
        .load::<(i32, Option<i32>, String, String, String, Option<String>)>(conn)
        .await?;
    let translated_verses = diesel::alias!(poem_translation_verses as translated_verses);
    let counts: HashMap<i32, i64> = feeling_branch_verses::table
        .inner_join(
            translated_verses.on(translated_verses
                .field(poem_translation_verses::poem_id)
                .eq(feeling_branch_verses::poem_id)
                .and(
                    translated_verses
                        .field(poem_translation_verses::position)
                        .eq(feeling_branch_verses::position),
                )
                .and(
                    translated_verses
                        .field(poem_translation_verses::locale)
                        .eq(locale),
                )),
        )
        .filter(
            feeling_branch_verses::poem_id
                .eq_any(poems::table.filter(shown_poem(locale)).select(poems::id)),
        )
        .group_by(feeling_branch_verses::feeling_id)
        .select((feeling_branch_verses::feeling_id, count_star()))
        .load::<(i32, i64)>(conn)
        .await?
        .into_iter()
        .collect();
    let shown: BTreeSet<i32> = rows
        .iter()
        .filter(|row| counts.contains_key(&row.0))
        .map(|row| row.0)
        .collect();
    rows.into_iter()
        .filter_map(|(id, parent_id, slug, original_name, name, description)| {
            counts.get(&id).map(|&verses| {
                Ok(TranslatedFeeling {
                    id,
                    slug,
                    name,
                    description,
                    parent_slug: parent_id
                        .filter(|parent| shown.contains(parent))
                        .and_then(|parent| slugs.get(&parent).cloned()),
                    verse_count: count(verses)?,
                    original_name,
                    locales: Vec::new(),
                })
            })
        })
        .collect()
}

async fn ending_pages(conn: &mut Conn, locale: &str) -> Result<Vec<TranslatedEnding>, StoreError> {
    word_endings::table
        .inner_join(
            word_ending_translations::table.on(word_ending_translations::ending
                .eq(word_endings::ending)
                .and(word_ending_translations::locale.eq(locale))),
        )
        .select((
            word_endings::ending,
            word_endings::parent,
            word_endings::slug,
            word_ending_translations::label,
            word_ending_translations::description,
            word_endings::words_count,
        ))
        .order((word_endings::words_count.desc(), word_endings::ending.asc()))
        .load::<(String, Option<String>, String, Option<String>, String, i32)>(conn)
        .await?
        .into_iter()
        .map(
            |(ending, parent, slug, label, description, words_count)| TranslatedEnding {
                ending,
                parent,
                slug,
                label,
                description,
                words_count: words_count.cast_unsigned(),
                locales: Vec::new(),
            },
        )
        .map(Ok)
        .collect()
}

async fn ending_locale_map(conn: &mut Conn) -> QueryResult<HashMap<String, Vec<String>>> {
    let mut found: HashMap<String, Vec<String>> = HashMap::new();
    for (ending, locale) in word_ending_translations::table
        .filter(
            word_ending_translations::ending
                .eq_any(word_endings::table.select(word_endings::ending)),
        )
        .select((
            word_ending_translations::ending,
            word_ending_translations::locale,
        ))
        .order(word_ending_translations::locale.asc())
        .load::<(String, String)>(conn)
        .await?
    {
        found.entry(ending).or_default().push(locale);
    }
    Ok(found)
}

fn sorted(mut locales: Vec<String>) -> Vec<String> {
    locales.sort();
    locales.dedup();
    locales
}

async fn poem_count(conn: &mut Conn, locale: &str) -> Result<u32, StoreError> {
    count(
        poems::table
            .filter(shown_poem(locale))
            .count()
            .get_result::<i64>(conn)
            .await?,
    )
}

async fn poet_count(conn: &mut Conn, locale: &str) -> Result<u32, StoreError> {
    count(
        poets::table
            .filter(shown_poet(locale))
            .count()
            .get_result::<i64>(conn)
            .await?,
    )
}

fn len(items: usize) -> u32 {
    u32::try_from(items).unwrap_or(u32::MAX)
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
            .map(|row| {
                (
                    row.slug,
                    TermText {
                        name: row.name,
                        description: row.description,
                    },
                )
            })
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

    async fn counts(&self) -> Result<Vec<LocaleCounts>, StoreError> {
        let mut conn = self.pool.get().await?;
        let mut all = Vec::new();
        let mut locales = translation_locales(&mut conn).await?;
        for kind in TermKind::ALL {
            locales.extend(term_locale_candidates(&mut conn, kind).await?);
        }
        for locale in locales {
            let counts = LocaleCounts {
                poems: poem_count(&mut conn, &locale).await?,
                poets: poet_count(&mut conn, &locale).await?,
                meters: len(term_pages(&mut conn, &locale, TermKind::Meters)
                    .await?
                    .len()),
                rhymes: len(term_pages(&mut conn, &locale, TermKind::Rhymes)
                    .await?
                    .len()),
                themes: len(term_pages(&mut conn, &locale, TermKind::Themes)
                    .await?
                    .len()),
                collections: len(term_pages(&mut conn, &locale, TermKind::Collections)
                    .await?
                    .len()),
                feelings: len(feeling_pages(&mut conn, &locale).await?.len()),
                words: len(ending_pages(&mut conn, &locale).await?.len()),
                locale,
            };
            if !counts.is_empty() {
                all.push(counts);
            }
        }
        Ok(all)
    }

    async fn alternates(
        &self,
        kind: PageKind,
        slug: &str,
    ) -> Result<Option<Vec<String>>, StoreError> {
        let mut conn = self.pool.get().await?;
        match kind {
            PageKind::Poems => {
                let Some(id) = poems::table
                    .filter(poems::slug.eq(slug))
                    .select(poems::id)
                    .first::<i32>(&mut conn)
                    .await
                    .optional()?
                else {
                    return Ok(None);
                };
                let mut found = poem_locales(&mut conn, &[id]).await?;
                Ok(Some(sorted(found.remove(&id).unwrap_or_default())))
            }
            PageKind::Poets => {
                let Some(id) = poets::table
                    .filter(poets::slug.eq(slug))
                    .select(poets::id)
                    .first::<i32>(&mut conn)
                    .await
                    .optional()?
                else {
                    return Ok(None);
                };
                let mut found = poet_locales(&mut conn, &[id]).await?;
                Ok(Some(sorted(found.remove(&id).unwrap_or_default())))
            }
            PageKind::Feelings => {
                let exists = feelings::table
                    .filter(feelings::slug.eq(slug))
                    .select(feelings::id)
                    .first::<i32>(&mut conn)
                    .await
                    .optional()?
                    .is_some();
                if !exists {
                    return Ok(None);
                }
                let candidates: Vec<String> = feeling_translations::table
                    .select(feeling_translations::locale)
                    .distinct()
                    .load(&mut conn)
                    .await?;
                let mut locales = Vec::new();
                for locale in candidates {
                    if feeling_pages(&mut conn, &locale)
                        .await?
                        .iter()
                        .any(|feeling| feeling.slug == slug)
                    {
                        locales.push(locale);
                    }
                }
                Ok(Some(sorted(locales)))
            }
            PageKind::Words => {
                let Some(ending) = word_endings::table
                    .filter(word_endings::slug.eq(slug))
                    .select(word_endings::ending)
                    .first::<String>(&mut conn)
                    .await
                    .optional()?
                else {
                    return Ok(None);
                };
                let mut found = ending_locale_map(&mut conn).await?;
                Ok(Some(sorted(found.remove(&ending).unwrap_or_default())))
            }
            PageKind::Meters | PageKind::Rhymes | PageKind::Themes | PageKind::Collections => {
                let Some(term_kind) = TermKind::of_page(kind) else {
                    return Ok(None);
                };
                let exists = match term_kind {
                    TermKind::Meters => {
                        meters::table
                            .filter(meters::slug.eq(slug))
                            .count()
                            .get_result::<i64>(&mut conn)
                            .await?
                    }
                    TermKind::Rhymes => {
                        rhymes::table
                            .filter(rhymes::slug.eq(slug))
                            .count()
                            .get_result::<i64>(&mut conn)
                            .await?
                    }
                    TermKind::Themes => {
                        themes::table
                            .filter(themes::slug.eq(slug))
                            .count()
                            .get_result::<i64>(&mut conn)
                            .await?
                    }
                    TermKind::Collections => {
                        collections::table
                            .filter(collections::slug.eq(slug))
                            .count()
                            .get_result::<i64>(&mut conn)
                            .await?
                    }
                    TermKind::Eras | TermKind::PoemTypes => 0,
                } > 0;
                if !exists {
                    return Ok(None);
                }
                let mut locales = Vec::new();
                for locale in term_locale_candidates(&mut conn, term_kind).await? {
                    if term_pages(&mut conn, &locale, term_kind)
                        .await?
                        .iter()
                        .any(|(_, term)| term.slug == slug)
                    {
                        locales.push(locale);
                    }
                }
                Ok(Some(sorted(locales)))
            }
        }
    }

    async fn poems(
        &self,
        locale: &str,
        filter: &PoemFilter,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<(Slice<TranslatedPoemItem, i32>, u32), StoreError> {
        let mut conn = self.pool.get().await?;
        let total = count(
            poems::table
                .filter(filtered_poem(locale, filter))
                .count()
                .get_result::<i64>(&mut conn)
                .await?,
        )?;
        let ids = ids_page(&mut conn, filtered_poem(locale, filter), cursor, page_size).await?;
        let page = paging::slice(ids, cursor, page_size, |id| *id);
        let mut titles = poem_titles(&mut conn, locale, &page.items).await?;
        let poet_ids: Vec<i32> = titles.values().map(|(_, _, poet_id)| *poet_id).collect();
        let poets = poet_labels(&mut conn, locale, &poet_ids).await?;
        let mut items = Vec::new();
        for id in &page.items {
            if let Some((slug, title, poet_id)) = titles.remove(id)
                && let Some(poet) = poets.get(&poet_id)
            {
                items.push(TranslatedPoemItem {
                    id: *id,
                    slug,
                    title,
                    poet: poet.clone(),
                });
            }
        }
        Ok((
            Slice {
                items,
                next: page.next,
                prev: page.prev,
            },
            total,
        ))
    }

    async fn poem_slugs(
        &self,
        locale: &str,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<(Slice<SlugLocales, i32>, u32), StoreError> {
        let mut conn = self.pool.get().await?;
        let total = poem_count(&mut conn, locale).await?;
        let ids = ids_page(&mut conn, Box::new(shown_poem(locale)), cursor, page_size).await?;
        let page = paging::slice(ids, cursor, page_size, |id| *id);
        let slugs: HashMap<i32, String> = poems::table
            .filter(poems::id.eq_any(&page.items))
            .select((poems::id, poems::slug))
            .load::<(i32, String)>(&mut conn)
            .await?
            .into_iter()
            .collect();
        let mut locales = poem_locales(&mut conn, &page.items).await?;
        let items = page
            .items
            .iter()
            .filter_map(|id| {
                slugs.get(id).map(|slug| SlugLocales {
                    key: *id,
                    slug: slug.clone(),
                    locales: sorted(locales.remove(id).unwrap_or_default()),
                })
            })
            .collect();
        Ok((
            Slice {
                items,
                next: page.next,
                prev: page.prev,
            },
            total,
        ))
    }

    async fn poem(&self, locale: &str, slug: &str) -> Result<Option<TranslatedPoem>, StoreError> {
        let mut conn = self.pool.get().await?;
        let Some((
            id,
            original_title,
            verse_count,
            poet_id,
            era_id,
            meter_id,
            theme_id,
            rhyme_id,
            poem_type_id,
        )) = poems::table
            .filter(poems::slug.eq(slug))
            .filter(shown_poem(locale))
            .select((
                poems::id,
                poems::title,
                poems::verse_count,
                poems::poet_id,
                poems::era_id,
                poems::meter_id,
                poems::theme_id,
                poems::rhyme_id,
                poems::poem_type_id,
            ))
            .first::<(i32, String, i32, i32, i32, i32, i32, i32, i64)>(&mut conn)
            .await
            .optional()?
        else {
            return Ok(None);
        };
        let (title, translator, source) = poem_translations::table
            .filter(poem_translations::poem_id.eq(id))
            .filter(poem_translations::locale.eq(locale))
            .select((
                poem_translations::title,
                poem_translations::translator,
                poem_translations::source,
            ))
            .first::<(String, Option<String>, Option<String>)>(&mut conn)
            .await?;
        let lines = poem_translation_verses::table
            .filter(poem_translation_verses::poem_id.eq(id))
            .filter(poem_translation_verses::locale.eq(locale))
            .select(poem_translation_verses::content)
            .order(poem_translation_verses::position.asc())
            .load::<String>(&mut conn)
            .await?;
        let (poet_slug, poet_name, original_poet_name) = poets::table
            .inner_join(poet_translations::table)
            .filter(poets::id.eq(poet_id))
            .filter(poet_translations::locale.eq(locale))
            .select((poets::slug, poet_translations::name, poets::name))
            .first::<(String, String, String)>(&mut conn)
            .await?;
        let era = term_label(&mut conn, locale, TermKind::Eras, i64::from(era_id)).await?;
        let meter = term_label(&mut conn, locale, TermKind::Meters, i64::from(meter_id)).await?;
        let theme = term_label(&mut conn, locale, TermKind::Themes, i64::from(theme_id)).await?;
        let rhyme = term_label(&mut conn, locale, TermKind::Rhymes, i64::from(rhyme_id)).await?;
        let poem_type = term_label(&mut conn, locale, TermKind::PoemTypes, poem_type_id).await?;
        let mut locales = poem_locales(&mut conn, &[id]).await?;
        Ok(Some(TranslatedPoem {
            slug: slug.to_string(),
            title,
            lines,
            original_verse_count: verse_count,
            translator,
            source,
            poet: Label {
                slug: poet_slug,
                name: poet_name,
            },
            era,
            meter,
            theme,
            rhyme,
            poem_type,
            original_title,
            original_poet_name,
            locales: sorted(locales.remove(&id).unwrap_or_default()),
        }))
    }

    async fn poets(
        &self,
        locale: &str,
        era: Option<&str>,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<(Slice<TranslatedPoetItem, i32>, u32), StoreError> {
        let mut conn = self.pool.get().await?;
        let era_ids: Option<Vec<i32>> = match era {
            Some(slug) => Some(
                eras::table
                    .filter(eras::slug.eq(slug))
                    .select(eras::id)
                    .load::<i32>(&mut conn)
                    .await?,
            ),
            None => None,
        };
        let mut total_query = poets::table.filter(shown_poet(locale)).into_boxed();
        let mut page_query = poets::table
            .filter(shown_poet(locale))
            .select(poets::id)
            .limit(paging::fetch_limit(page_size))
            .into_boxed();
        if let Some(ids) = &era_ids {
            total_query = total_query.filter(poets::era_id.eq_any(ids.clone()));
            page_query = page_query.filter(poets::era_id.eq_any(ids.clone()));
        }
        let total = count(total_query.count().get_result::<i64>(&mut conn).await?)?;
        let page_query = match cursor {
            Some(Cursor::After(id)) => page_query.filter(poets::id.gt(*id)).order(poets::id.asc()),
            Some(Cursor::Before(id)) => {
                page_query.filter(poets::id.lt(*id)).order(poets::id.desc())
            }
            None => page_query.order(poets::id.asc()),
        };
        let ids = page_query.load::<i32>(&mut conn).await?;
        let page = paging::slice(ids, cursor, page_size, |id| *id);
        let rows: HashMap<i32, (String, String, i32)> = poets::table
            .inner_join(poet_translations::table)
            .filter(poets::id.eq_any(&page.items))
            .filter(poet_translations::locale.eq(locale))
            .select((
                poets::id,
                poets::slug,
                poet_translations::name,
                poets::era_id,
            ))
            .load::<(i32, String, String, i32)>(&mut conn)
            .await?
            .into_iter()
            .map(|(id, slug, name, era_id)| (id, (slug, name, era_id)))
            .collect();
        let era_labels: HashMap<i64, Label> = term_rows(&mut conn, locale, TermKind::Eras)
            .await?
            .into_iter()
            .map(|row| {
                (
                    row.id,
                    Label {
                        slug: row.slug,
                        name: row.name,
                    },
                )
            })
            .collect();
        let items = page
            .items
            .iter()
            .filter_map(|id| {
                rows.get(id).map(|(slug, name, era_id)| TranslatedPoetItem {
                    id: *id,
                    slug: slug.clone(),
                    name: name.clone(),
                    era: era_labels.get(&i64::from(*era_id)).cloned(),
                })
            })
            .collect();
        Ok((
            Slice {
                items,
                next: page.next,
                prev: page.prev,
            },
            total,
        ))
    }

    async fn poet_slugs(&self, locale: &str) -> Result<Vec<SlugLocales>, StoreError> {
        let mut conn = self.pool.get().await?;
        let rows = poets::table
            .filter(shown_poet(locale))
            .select((poets::id, poets::slug))
            .order(poets::id.asc())
            .load::<(i32, String)>(&mut conn)
            .await?;
        let ids: Vec<i32> = rows.iter().map(|(id, _)| *id).collect();
        let mut locales = poet_locales(&mut conn, &ids).await?;
        Ok(rows
            .into_iter()
            .map(|(key, slug)| SlugLocales {
                key,
                slug,
                locales: sorted(locales.remove(&key).unwrap_or_default()),
            })
            .collect())
    }

    async fn poet(&self, locale: &str, slug: &str) -> Result<Option<TranslatedPoet>, StoreError> {
        let mut conn = self.pool.get().await?;
        let Some((id, original_name, era_id)) = poets::table
            .filter(poets::slug.eq(slug))
            .filter(shown_poet(locale))
            .select((poets::id, poets::name, poets::era_id))
            .first::<(i32, String, i32)>(&mut conn)
            .await
            .optional()?
        else {
            return Ok(None);
        };
        let (name, nickname, bio) = poet_translations::table
            .filter(poet_translations::poet_id.eq(id))
            .filter(poet_translations::locale.eq(locale))
            .select((
                poet_translations::name,
                poet_translations::nickname,
                poet_translations::bio,
            ))
            .first::<(String, Option<String>, Option<String>)>(&mut conn)
            .await?;
        let poems_count = count(
            poems::table
                .filter(shown_poem(locale))
                .filter(poems::poet_id.eq(id))
                .count()
                .get_result::<i64>(&mut conn)
                .await?,
        )?;
        let era = term_label(&mut conn, locale, TermKind::Eras, i64::from(era_id)).await?;
        let mut locales = poet_locales(&mut conn, &[id]).await?;
        Ok(Some(TranslatedPoet {
            slug: slug.to_string(),
            name,
            nickname,
            bio,
            era,
            poems_count,
            original_name,
            locales: sorted(locales.remove(&id).unwrap_or_default()),
        }))
    }

    async fn terms(&self, locale: &str, kind: TermKind) -> Result<Vec<TranslatedTerm>, StoreError> {
        let mut conn = self.pool.get().await?;
        terms_with_locales(&mut conn, locale, kind).await
    }

    async fn feelings(&self, locale: &str) -> Result<Vec<TranslatedFeeling>, StoreError> {
        let mut conn = self.pool.get().await?;
        let candidates: Vec<String> = feeling_translations::table
            .select(feeling_translations::locale)
            .distinct()
            .load(&mut conn)
            .await?;
        let mut by_slug: BTreeMap<String, Vec<String>> = BTreeMap::new();
        let mut wanted = Vec::new();
        for candidate in candidates {
            let pages = feeling_pages(&mut conn, &candidate).await?;
            for feeling in &pages {
                by_slug
                    .entry(feeling.slug.clone())
                    .or_default()
                    .push(candidate.clone());
            }
            if candidate == locale {
                wanted = pages;
            }
        }
        Ok(wanted
            .into_iter()
            .map(|mut feeling| {
                feeling.locales = sorted(by_slug.remove(&feeling.slug).unwrap_or_default());
                feeling
            })
            .collect())
    }

    async fn feeling_verses(
        &self,
        locale: &str,
        feeling_id: i32,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Slice<TranslatedVerse, i32>, StoreError> {
        let mut conn = self.pool.get().await?;
        let translated_verses = diesel::alias!(poem_translation_verses as translated_verses);
        let query = feeling_branch_verses::table
            .inner_join(
                translated_verses.on(translated_verses
                    .field(poem_translation_verses::poem_id)
                    .eq(feeling_branch_verses::poem_id)
                    .and(
                        translated_verses
                            .field(poem_translation_verses::position)
                            .eq(feeling_branch_verses::position),
                    )
                    .and(
                        translated_verses
                            .field(poem_translation_verses::locale)
                            .eq(locale),
                    )),
            )
            .filter(feeling_branch_verses::feeling_id.eq(feeling_id))
            .filter(
                feeling_branch_verses::poem_id
                    .eq_any(poems::table.filter(shown_poem(locale)).select(poems::id)),
            )
            .select((
                feeling_branch_verses::rank,
                feeling_branch_verses::poem_id,
                feeling_branch_verses::position,
                translated_verses.field(poem_translation_verses::content),
            ))
            .limit(paging::fetch_limit(page_size))
            .into_boxed();
        let query = match cursor {
            Some(Cursor::After(rank)) => query
                .filter(feeling_branch_verses::rank.gt(*rank))
                .order(feeling_branch_verses::rank.asc()),
            Some(Cursor::Before(rank)) => query
                .filter(feeling_branch_verses::rank.lt(*rank))
                .order(feeling_branch_verses::rank.desc()),
            None => query.order(feeling_branch_verses::rank.asc()),
        };
        let rows = query.load::<(i32, i32, i32, String)>(&mut conn).await?;
        let page = paging::slice(rows, cursor, page_size, |(rank, ..)| *rank);
        let poem_ids: Vec<i32> = page.items.iter().map(|(_, poem_id, ..)| *poem_id).collect();
        let titles = poem_titles(&mut conn, locale, &poem_ids).await?;
        let poet_ids: Vec<i32> = titles.values().map(|(_, _, poet_id)| *poet_id).collect();
        let poets = poet_labels(&mut conn, locale, &poet_ids).await?;
        let items = page
            .items
            .into_iter()
            .filter_map(|(rank, poem_id, position, content)| {
                let (slug, title, poet_id) = titles.get(&poem_id)?;
                Some(TranslatedVerse {
                    rank,
                    content,
                    position,
                    poem: Label {
                        slug: slug.clone(),
                        name: title.clone(),
                    },
                    poet: poets.get(poet_id)?.clone(),
                })
            })
            .collect();
        Ok(Slice {
            items,
            next: page.next,
            prev: page.prev,
        })
    }

    async fn endings(&self, locale: &str) -> Result<Vec<TranslatedEnding>, StoreError> {
        let mut conn = self.pool.get().await?;
        let mut locales = ending_locale_map(&mut conn).await?;
        Ok(ending_pages(&mut conn, locale)
            .await?
            .into_iter()
            .map(|mut ending| {
                ending.locales = locales.remove(&ending.ending).unwrap_or_default();
                ending
            })
            .collect())
    }

    async fn glossed_words(
        &self,
        locale: &str,
        ending: &str,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Slice<GlossedWord, i32>, StoreError> {
        let (first, last) = paging::rank_window(cursor, page_size);
        let mut conn = self.pool.get().await?;
        let query = word_ending_words::table
            .left_join(
                word_glosses::table.on(word_glosses::word
                    .eq(word_ending_words::word)
                    .and(word_glosses::locale.eq(locale))),
            )
            .filter(word_ending_words::ending.eq(ending))
            .filter(word_ending_words::rank.between(first, last))
            .select((
                word_ending_words::rank,
                word_ending_words::word,
                word_ending_words::uses,
                word_ending_words::final_uses,
                word_glosses::gloss.nullable(),
            ))
            .into_boxed();
        let query = if cursor.is_some_and(Cursor::is_before) {
            query.order(word_ending_words::rank.desc())
        } else {
            query.order(word_ending_words::rank.asc())
        };
        let rows = query
            .load::<(i32, String, i32, i32, Option<String>)>(&mut conn)
            .await?;
        Ok(
            paging::slice(rows, cursor, page_size, |(rank, ..)| *rank).map(
                |(rank, word, uses, final_uses, gloss)| GlossedWord {
                    rank,
                    word,
                    uses,
                    final_uses,
                    gloss,
                },
            ),
        )
    }
}
