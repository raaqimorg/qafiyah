use std::collections::HashMap;

use diesel::prelude::*;
use diesel_async::{AsyncPgConnection, RunQueryDsl};

use crate::db::corpus::{
    feeling_translations, feelings, poem_translation_verses, poem_translations, poems,
    poet_translations, poets, word_ending_translations, word_glosses,
};
use crate::domain::translations::{EndingText, PoemText, PoetText, TermText};

type Conn = AsyncPgConnection;

pub async fn poem_text(conn: &mut Conn, locale: &str, slug: &str) -> QueryResult<Option<PoemText>> {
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
        .first::<(i32, String, Option<String>, Option<String>)>(conn)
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
        .load::<String>(conn)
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

pub async fn poem_titles(
    conn: &mut Conn,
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
        .load::<(String, String)>(conn)
        .await?
        .into_iter()
        .collect())
}

pub async fn poet_texts(
    conn: &mut Conn,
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
        .load::<(String, String, Option<String>, Option<String>)>(conn)
        .await?
        .into_iter()
        .map(|(slug, name, nickname, bio)| {
            (
                slug,
                PoetText {
                    name,
                    nickname,
                    bio,
                },
            )
        })
        .collect())
}

pub async fn feeling_texts(
    conn: &mut Conn,
    locale: &str,
) -> QueryResult<HashMap<String, TermText>> {
    Ok(feeling_translations::table
        .inner_join(feelings::table)
        .filter(feeling_translations::locale.eq(locale))
        .select((
            feelings::slug,
            feeling_translations::name,
            feeling_translations::description,
        ))
        .load::<(String, String, Option<String>)>(conn)
        .await?
        .into_iter()
        .map(|(slug, name, description)| (slug, TermText { name, description }))
        .collect())
}

pub async fn ending_texts(
    conn: &mut Conn,
    locale: &str,
) -> QueryResult<HashMap<String, EndingText>> {
    Ok(word_ending_translations::table
        .filter(word_ending_translations::locale.eq(locale))
        .select((
            word_ending_translations::ending,
            word_ending_translations::label,
            word_ending_translations::description,
        ))
        .load::<(String, Option<String>, String)>(conn)
        .await?
        .into_iter()
        .map(|(ending, label, description)| (ending, EndingText { label, description }))
        .collect())
}

pub async fn glosses(
    conn: &mut Conn,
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
        .load::<(String, String)>(conn)
        .await?
        .into_iter()
        .collect())
}

pub async fn verse_texts(
    conn: &mut Conn,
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
        .load::<(String, i32, String)>(conn)
        .await?
        .into_iter()
        .filter(|(slug, position, _)| verses.contains(&(slug.clone(), *position)))
        .map(|(slug, position, content)| ((slug, position), content))
        .collect())
}
