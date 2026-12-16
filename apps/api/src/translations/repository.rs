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
    themes, word_ending_translations, word_glosses,
};
use crate::database::{PgPool, StoreError};
use crate::taxonomies::types::Taxonomy;
use crate::translations::service::TranslationRepository;
use crate::translations::types::{EndingText, PoemText, PoetText, TermText, TextRequest, Texts};

type Conn = AsyncPgConnection;

type TermRow = (String, String, Option<String>);

async fn poem_text(mut conn: &Conn, locale: &str, slug: &str) -> QueryResult<Option<PoemText>> {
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
    let lines = poem_translation_verses::table
        .filter(poem_translation_verses::poem_id.eq(id))
        .filter(poem_translation_verses::locale.eq(locale))
        .order(poem_translation_verses::position.asc())
        .select(poem_translation_verses::content)
        .load::<String>(&mut conn)
        .await?;
    if lines.is_empty() {
        return Ok(None);
    }
    Ok(Some(PoemText {
        title,
        translator,
        source,
        lines,
    }))
}

async fn poem_titles(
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

async fn poet_texts(
    mut conn: &Conn,
    locale: &str,
    slugs: &[String],
) -> QueryResult<HashMap<String, PoetText>> {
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
            poet_translations::bio,
        ))
        .load::<(String, String, Option<String>, Option<String>)>(&mut conn)
        .await?
        .into_iter()
        .map(|(slug, name, nickname, biography)| {
            (
                slug,
                PoetText {
                    name,
                    nickname,
                    biography,
                },
            )
        })
        .collect())
}

async fn feeling_texts(mut conn: &Conn, locale: &str) -> QueryResult<HashMap<String, TermText>> {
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
        .map(|(slug, name, description)| (slug, TermText { name, description }))
        .collect())
}

async fn ending_texts(mut conn: &Conn, locale: &str) -> QueryResult<HashMap<String, EndingText>> {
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
        .map(|(ending, label, description)| (ending, EndingText { label, description }))
        .collect())
}

async fn glosses(
    mut conn: &Conn,
    locale: &str,
    words: &[String],
) -> QueryResult<HashMap<String, String>> {
    if words.is_empty() {
        return Ok(HashMap::new());
    }
    Ok(word_glosses::table
        .filter(word_glosses::locale.eq(locale))
        .filter(word_glosses::word.eq_any(words))
        .select((word_glosses::word, word_glosses::gloss))
        .load::<(String, String)>(&mut conn)
        .await?
        .into_iter()
        .collect())
}

async fn verse_texts(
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

async fn term_rows(mut conn: &Conn, locale: &str, taxonomy: Taxonomy) -> QueryResult<Vec<TermRow>> {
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

async fn terms(
    conn: &Conn,
    locale: &str,
    taxonomies: &[Taxonomy],
) -> QueryResult<HashMap<Taxonomy, HashMap<String, TermText>>> {
    let rows = try_join_all(
        taxonomies
            .iter()
            .map(|taxonomy| term_rows(conn, locale, *taxonomy)),
    )
    .await?;
    Ok(taxonomies
        .iter()
        .copied()
        .zip(rows)
        .map(|(taxonomy, rows)| {
            let texts = rows
                .into_iter()
                .map(|(slug, name, description)| (slug, TermText { name, description }))
                .collect();
            (taxonomy, texts)
        })
        .collect())
}

async fn optional_poem_text(
    conn: &Conn,
    locale: &str,
    slug: Option<&str>,
) -> QueryResult<Option<PoemText>> {
    match slug {
        Some(slug) => poem_text(conn, locale, slug).await,
        None => Ok(None),
    }
}

async fn when<T: Default>(
    wanted: bool,
    query: impl Future<Output = QueryResult<T>>,
) -> QueryResult<T> {
    if wanted {
        query.await
    } else {
        Ok(T::default())
    }
}

pub async fn texts(conn: &Conn, locale: &str, request: &TextRequest) -> QueryResult<Texts> {
    let (poem, poems, poets, terms, feelings, endings, glosses, verses) = tokio::try_join!(
        optional_poem_text(conn, locale, request.poem.as_deref()),
        poem_titles(conn, locale, &request.poems),
        poet_texts(conn, locale, &request.poets),
        terms(conn, locale, &request.terms),
        when(request.feelings, feeling_texts(conn, locale)),
        when(request.endings, ending_texts(conn, locale)),
        glosses(conn, locale, &request.words),
        verse_texts(conn, locale, &request.verses),
    )?;
    Ok(Texts {
        poem,
        poems,
        poets,
        terms,
        feelings,
        endings,
        glosses,
        verses,
    })
}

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
        use crate::database::corpus::translation_locales::dsl as published;
        let mut conn = self.pool.get().await?;
        Ok(diesel::select(dsl::exists(
            published::translation_locales.filter(published::locale.eq(locale)),
        ))
        .get_result(&mut conn)
        .await?)
    }

    async fn texts(&self, locale: &str, request: &TextRequest) -> Result<Texts, StoreError> {
        let pooled = self.pool.get().await?;
        Ok(texts(&pooled, locale, request).await?)
    }

    async fn published_locales(&self) -> Result<Vec<String>, StoreError> {
        use crate::database::corpus::translation_locales::dsl as published;
        let mut conn = self.pool.get().await?;
        Ok(published::translation_locales
            .select(published::locale)
            .order(published::locale.asc())
            .load(&mut conn)
            .await?)
    }
}
