use std::collections::HashMap;

use async_trait::async_trait;
use diesel::dsl;
use diesel::prelude::*;
use diesel_async::{AsyncPgConnection, RunQueryDsl};
use futures_util::future::try_join_all;

use crate::database::corpus::{
    collection_translations, collections, era_translations, eras, feeling_translations, feelings,
    meter_translations, meters, poem_translation_verses, poem_translations, poem_type_translations,
    poem_types, poems, poet_translations, poets, rhyme_translations, rhymes, theme_translations,
    themes, word_ending_translations, word_meanings,
};
use crate::database::{PgPool, StoreError};
use crate::features::taxonomies::types::Taxonomy;
use crate::features::translations::types::{
    PoemTranslationRow, PoetTranslationRow, TermTranslationRow, TranslationRequest,
    TranslationRows, WordEndingTranslationRow,
};

#[async_trait]
pub trait TranslationRepository: Send + Sync {
    async fn is_published(&self, locale: &str) -> Result<bool, StoreError>;
    async fn list_published_locales(&self) -> Result<Vec<String>, StoreError>;
    async fn list_translations(
        &self,
        locale: &str,
        request: &TranslationRequest,
    ) -> Result<TranslationRows, StoreError>;
}

type Conn = AsyncPgConnection;

type TermRow = (String, String, Option<String>);

async fn find_poem_translation(
    mut conn: &Conn,
    locale: &str,
    slug: &str,
) -> QueryResult<Option<PoemTranslationRow>> {
    let Some((id, title, translator, source)) = poem_translations::table
        .inner_join(poems::table)
        .filter(poems::slug.eq(slug))
        .filter(poem_translations::locale.eq(locale))
        .select((
            poems::id,
            poem_translations::title,
            poem_translations::translator,
            poem_translations::source,
        ))
        .first::<(i32, String, Option<String>, Option<String>)>(&mut conn)
        .await
        .optional()?
    else {
        return Ok(None);
    };
    let verses = poem_translation_verses::table
        .filter(poem_translation_verses::poem_id.eq(id))
        .filter(poem_translation_verses::locale.eq(locale))
        .order(poem_translation_verses::position.asc())
        .select(poem_translation_verses::content)
        .load::<String>(&mut conn)
        .await?;
    if verses.is_empty() {
        return Ok(None);
    }
    Ok(Some(PoemTranslationRow {
        title,
        translator,
        source,
        verses,
    }))
}

async fn list_poem_titles(
    mut conn: &Conn,
    locale: &str,
    slugs: &[String],
) -> QueryResult<HashMap<String, String>> {
    if slugs.is_empty() {
        return Ok(HashMap::new());
    }
    Ok(poem_translations::table
        .inner_join(poems::table)
        .filter(poems::slug.eq_any(slugs))
        .filter(poem_translations::locale.eq(locale))
        .select((poems::slug, poem_translations::title))
        .load::<(String, String)>(&mut conn)
        .await?
        .into_iter()
        .collect())
}

async fn list_poet_translations(
    mut conn: &Conn,
    locale: &str,
    slugs: &[String],
) -> QueryResult<HashMap<String, PoetTranslationRow>> {
    if slugs.is_empty() {
        return Ok(HashMap::new());
    }
    Ok(poet_translations::table
        .inner_join(poets::table)
        .filter(poets::slug.eq_any(slugs))
        .filter(poet_translations::locale.eq(locale))
        .select((
            poets::slug,
            poet_translations::name,
            poet_translations::nickname,
            poet_translations::biography,
        ))
        .load::<(String, String, Option<String>, Option<String>)>(&mut conn)
        .await?
        .into_iter()
        .map(|(slug, name, nickname, biography)| {
            (
                slug,
                PoetTranslationRow {
                    name,
                    nickname,
                    biography,
                },
            )
        })
        .collect())
}

async fn list_feeling_translations(
    mut conn: &Conn,
    locale: &str,
) -> QueryResult<HashMap<String, TermTranslationRow>> {
    Ok(feeling_translations::table
        .inner_join(feelings::table)
        .filter(feeling_translations::locale.eq(locale))
        .select((
            feelings::slug,
            feeling_translations::name,
            feeling_translations::description,
        ))
        .load::<(String, String, Option<String>)>(&mut conn)
        .await?
        .into_iter()
        .map(|(slug, name, description)| (slug, TermTranslationRow { name, description }))
        .collect())
}

async fn list_word_ending_translations(
    mut conn: &Conn,
    locale: &str,
) -> QueryResult<HashMap<String, WordEndingTranslationRow>> {
    Ok(word_ending_translations::table
        .filter(word_ending_translations::locale.eq(locale))
        .select((
            word_ending_translations::ending,
            word_ending_translations::label,
            word_ending_translations::description,
        ))
        .load::<(String, Option<String>, String)>(&mut conn)
        .await?
        .into_iter()
        .map(|(ending, label, description)| {
            (ending, WordEndingTranslationRow { label, description })
        })
        .collect())
}

async fn list_meanings(
    mut conn: &Conn,
    locale: &str,
    words: &[String],
) -> QueryResult<HashMap<String, String>> {
    if words.is_empty() {
        return Ok(HashMap::new());
    }
    Ok(word_meanings::table
        .filter(word_meanings::locale.eq(locale))
        .filter(word_meanings::word.eq_any(words))
        .select((word_meanings::word, word_meanings::meaning))
        .load::<(String, String)>(&mut conn)
        .await?
        .into_iter()
        .collect())
}

async fn list_verse_translations(
    mut conn: &Conn,
    locale: &str,
    verses: &[(String, i32)],
) -> QueryResult<HashMap<(String, i32), String>> {
    if verses.is_empty() {
        return Ok(HashMap::new());
    }
    let slugs: Vec<&String> = verses.iter().map(|(slug, _)| slug).collect();
    let positions: Vec<i32> = verses.iter().map(|(_, position)| *position).collect();
    Ok(poem_translation_verses::table
        .inner_join(poems::table.on(poems::id.eq(poem_translation_verses::poem_id)))
        .filter(poem_translation_verses::locale.eq(locale))
        .filter(poems::slug.eq_any(slugs))
        .filter(poem_translation_verses::position.eq_any(positions))
        .select((
            poems::slug,
            poem_translation_verses::position,
            poem_translation_verses::content,
        ))
        .load::<(String, i32, String)>(&mut conn)
        .await?
        .into_iter()
        .filter(|(slug, position, _)| verses.contains(&(slug.clone(), *position)))
        .map(|(slug, position, content)| ((slug, position), content))
        .collect())
}

async fn list_term_rows(
    mut conn: &Conn,
    locale: &str,
    taxonomy: Taxonomy,
) -> QueryResult<Vec<TermRow>> {
    match taxonomy {
        Taxonomy::Era => {
            eras::table
                .inner_join(era_translations::table)
                .filter(era_translations::locale.eq(locale))
                .select((
                    eras::slug,
                    era_translations::name,
                    era_translations::description,
                ))
                .load(&mut conn)
                .await
        }
        Taxonomy::Meter => {
            meters::table
                .inner_join(meter_translations::table)
                .filter(meter_translations::locale.eq(locale))
                .select((
                    meters::slug,
                    meter_translations::name,
                    meter_translations::description,
                ))
                .load(&mut conn)
                .await
        }
        Taxonomy::Rhyme => {
            rhymes::table
                .inner_join(rhyme_translations::table)
                .filter(rhyme_translations::locale.eq(locale))
                .select((
                    rhymes::slug,
                    rhyme_translations::name,
                    rhyme_translations::description,
                ))
                .load(&mut conn)
                .await
        }
        Taxonomy::Theme => {
            themes::table
                .inner_join(theme_translations::table)
                .filter(theme_translations::locale.eq(locale))
                .select((
                    themes::slug,
                    theme_translations::name,
                    theme_translations::description,
                ))
                .load(&mut conn)
                .await
        }
        Taxonomy::Collection => {
            collections::table
                .inner_join(collection_translations::table)
                .filter(collection_translations::locale.eq(locale))
                .select((
                    collections::slug,
                    collection_translations::name,
                    collection_translations::description,
                ))
                .load(&mut conn)
                .await
        }
        Taxonomy::PoemType => {
            poem_types::table
                .inner_join(poem_type_translations::table)
                .filter(poem_type_translations::locale.eq(locale))
                .select((
                    poem_types::slug,
                    poem_type_translations::name,
                    poem_type_translations::description,
                ))
                .load(&mut conn)
                .await
        }
    }
}

async fn list_term_translations(
    conn: &Conn,
    locale: &str,
    taxonomies: &[Taxonomy],
) -> QueryResult<HashMap<Taxonomy, HashMap<String, TermTranslationRow>>> {
    let rows = try_join_all(
        taxonomies
            .iter()
            .map(|taxonomy| list_term_rows(conn, locale, *taxonomy)),
    )
    .await?;
    Ok(taxonomies
        .iter()
        .copied()
        .zip(rows)
        .map(|(taxonomy, rows)| {
            let translations = rows
                .into_iter()
                .map(|(slug, name, description)| (slug, TermTranslationRow { name, description }))
                .collect();
            (taxonomy, translations)
        })
        .collect())
}

async fn find_optional_poem_translation(
    conn: &Conn,
    locale: &str,
    slug: Option<&str>,
) -> QueryResult<Option<PoemTranslationRow>> {
    match slug {
        Some(slug) => find_poem_translation(conn, locale, slug).await,
        None => Ok(None),
    }
}

async fn if_requested<T: Default>(
    is_requested: bool,
    query: impl Future<Output = QueryResult<T>>,
) -> QueryResult<T> {
    if is_requested {
        query.await
    } else {
        Ok(T::default())
    }
}

async fn list_translations(
    conn: &Conn,
    locale: &str,
    request: &TranslationRequest,
) -> QueryResult<TranslationRows> {
    let (poem, poems, poets, terms, feelings, word_endings, meanings, verses) = tokio::try_join!(
        find_optional_poem_translation(conn, locale, request.poem.as_deref()),
        list_poem_titles(conn, locale, &request.poems),
        list_poet_translations(conn, locale, &request.poets),
        list_term_translations(conn, locale, &request.terms),
        if_requested(
            request.has_feelings,
            list_feeling_translations(conn, locale)
        ),
        if_requested(
            request.has_word_endings,
            list_word_ending_translations(conn, locale)
        ),
        list_meanings(conn, locale, &request.words),
        list_verse_translations(conn, locale, &request.verses),
    )?;
    Ok(TranslationRows {
        poem,
        poems,
        poets,
        terms,
        feelings,
        word_endings,
        meanings,
        verses,
    })
}

pub struct PgTranslationRepository {
    pool: PgPool,
}

impl PgTranslationRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl TranslationRepository for PgTranslationRepository {
    async fn is_published(&self, locale: &str) -> Result<bool, StoreError> {
        use crate::database::corpus::published_locales::dsl as published;
        let mut conn = self.pool.get().await?;
        Ok(diesel::select(dsl::exists(
            published::published_locales.filter(published::locale.eq(locale)),
        ))
        .get_result(&mut conn)
        .await?)
    }

    async fn list_translations(
        &self,
        locale: &str,
        request: &TranslationRequest,
    ) -> Result<TranslationRows, StoreError> {
        let pooled = self.pool.get().await?;
        Ok(list_translations(&pooled, locale, request).await?)
    }

    async fn list_published_locales(&self) -> Result<Vec<String>, StoreError> {
        use crate::database::corpus::published_locales::dsl as published;
        let mut conn = self.pool.get().await?;
        Ok(published::published_locales
            .select(published::locale)
            .order(published::locale.asc())
            .load(&mut conn)
            .await?)
    }
}
