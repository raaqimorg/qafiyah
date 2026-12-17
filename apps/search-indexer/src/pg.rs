use std::collections::HashMap;
use std::time::Duration;

use async_trait::async_trait;
use diesel::dsl::not;
use diesel::pg::Pg;
use diesel::prelude::*;
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};
use qafiyah_corpus::schema::{
    collections, eras, meters, poem_popularity, poem_translation_verses, poem_translations,
    poem_types, poem_verses, poems, poet_stats, poet_translations, poets, rhymes, themes, verses,
};
use qafiyah_search::ENGLISH_LOCALE;

use crate::corpus::{Corpus, CorpusPoem, CorpusPoet};
use crate::error::IndexerError;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const QUERY_TIMEOUT: Duration = Duration::from_secs(60);
const VERSE_SEPARATOR: &str = "\n";

#[derive(Queryable, Selectable)]
#[diesel(table_name = poems, check_for_backend(Pg))]
struct PoemRow {
    id: i32,
    slug: String,
    title: String,
    #[diesel(select_expression = poets::id)]
    poet_id: i32,
    #[diesel(select_expression = poets::name)]
    poet_name: String,
    #[diesel(select_expression = poets::slug)]
    poet_slug: String,
    #[diesel(select_expression = poets::has_avatar)]
    poet_has_avatar: bool,
    #[diesel(select_expression = poets::is_anonymous)]
    poet_is_anonymous: bool,
    #[diesel(select_expression = eras::name)]
    era_name: String,
    #[diesel(select_expression = eras::slug)]
    era_slug: String,
    #[diesel(select_expression = meters::name)]
    meter_name: String,
    #[diesel(select_expression = meters::slug)]
    meter_slug: String,
    #[diesel(select_expression = themes::slug)]
    theme_slug: String,
    #[diesel(select_expression = rhymes::slug)]
    rhyme_slug: String,
    #[diesel(select_expression = poem_types::slug)]
    poem_type_slug: String,
    #[diesel(select_expression = collections::slug.nullable())]
    collection_slug: Option<String>,
    #[diesel(select_expression = collections::name.nullable())]
    collection_name: Option<String>,
    #[diesel(select_expression = poet_stats::poem_count.nullable())]
    poet_poem_count: Option<i64>,
    variant_of_id: Option<i32>,
}

#[derive(Queryable, Selectable)]
#[diesel(table_name = poets, check_for_backend(Pg))]
struct PoetRow {
    id: i32,
    slug: String,
    name: String,
    nickname: Option<String>,
    #[diesel(select_expression = eras::name)]
    era_name: String,
    #[diesel(select_expression = eras::slug)]
    era_slug: String,
    #[diesel(select_expression = poet_stats::poem_count.nullable())]
    poem_count: Option<i64>,
}

pub(crate) struct PgCorpus {
    conn: AsyncPgConnection,
}

pub(crate) async fn connect(url: &str) -> Result<PgCorpus, IndexerError> {
    let conn = tokio::time::timeout(CONNECT_TIMEOUT, AsyncPgConnection::establish(url))
        .await
        .map_err(|_| IndexerError::Postgres("postgres connect: timed out".to_string()))?
        .map_err(|e| IndexerError::Postgres(format!("postgres connect: {e}")))?;
    Ok(PgCorpus { conn })
}

async fn within<T>(
    stage: &str,
    query: impl Future<Output = QueryResult<T>>,
) -> Result<T, IndexerError> {
    tokio::time::timeout(QUERY_TIMEOUT, query)
        .await
        .map_err(|_| IndexerError::Postgres(format!("{stage}: query timed out")))?
        .map_err(|e| IndexerError::Postgres(format!("{stage}: {e}")))
}

#[derive(Default)]
struct EnglishTranslation {
    titles: HashMap<i32, String>,
    verses: Vec<(i32, String)>,
    poet_names: HashMap<i32, String>,
}

fn join_verses(verses: Vec<(i32, String)>) -> HashMap<i32, String> {
    let mut contents: HashMap<i32, Vec<String>> = HashMap::new();
    for (poem_id, content) in verses {
        contents.entry(poem_id).or_default().push(content);
    }
    contents
        .into_iter()
        .map(|(poem_id, verses)| (poem_id, verses.join(VERSE_SEPARATOR)))
        .collect()
}

fn to_corpus_poems(
    rows: Vec<PoemRow>,
    verses: Vec<(i32, String)>,
    viewer_counts: &HashMap<i32, i32>,
    mut english_translation: EnglishTranslation,
) -> Vec<CorpusPoem> {
    let mut contents = join_verses(verses);
    let mut english_contents = join_verses(english_translation.verses);
    rows.into_iter()
        .map(|row| CorpusPoem {
            content: contents.remove(&row.id).unwrap_or_default(),
            title_en: english_translation
                .titles
                .remove(&row.id)
                .unwrap_or_default(),
            content_en: english_contents.remove(&row.id).unwrap_or_default(),
            poet_name_en: english_translation
                .poet_names
                .get(&row.poet_id)
                .cloned()
                .unwrap_or_default(),
            primary_id: row.variant_of_id.unwrap_or(row.id),
            is_primary: row.variant_of_id.is_none(),
            id: row.id,
            slug: row.slug,
            title: row.title,
            poet_name: row.poet_name,
            poet_slug: row.poet_slug,
            poet_has_avatar: row.poet_has_avatar,
            poet_is_anonymous: row.poet_is_anonymous,
            era_name: row.era_name,
            era_slug: row.era_slug,
            meter_name: row.meter_name,
            meter_slug: row.meter_slug,
            theme_slug: row.theme_slug,
            rhyme_slug: row.rhyme_slug,
            poem_type_slug: row.poem_type_slug,
            collection_slug: row.collection_slug.unwrap_or_default(),
            collection_name: row.collection_name.unwrap_or_default(),
            poet_poem_count: row.poet_poem_count.unwrap_or(0),
            viewer_count: viewer_counts.get(&row.id).copied(),
        })
        .collect()
}

async fn stream_poem_batch(
    mut conn: &AsyncPgConnection,
    after_id: i32,
    limit: i64,
) -> Result<Vec<CorpusPoem>, IndexerError> {
    let rows: Vec<PoemRow> = within(
        "stream_poem_batch",
        poems::table
            .inner_join(poets::table.on(poets::id.eq(poems::poet_id)))
            .inner_join(eras::table.on(eras::id.eq(poets::era_id)))
            .inner_join(meters::table.on(meters::id.eq(poems::meter_id)))
            .inner_join(themes::table.on(themes::id.eq(poems::theme_id)))
            .inner_join(rhymes::table.on(rhymes::id.eq(poems::rhyme_id)))
            .inner_join(poem_types::table.on(poem_types::id.eq(poems::poem_type_id)))
            .left_join(collections::table.on(poems::collection_id.eq(collections::id.nullable())))
            .left_join(poet_stats::table.on(poet_stats::slug.eq(poets::slug.nullable())))
            .filter(poems::id.gt(after_id))
            .filter(not(poems::is_hidden))
            .order(poems::id.asc())
            .limit(limit)
            .select(PoemRow::as_select())
            .load(&mut conn),
    )
    .await?;
    let ids: Vec<i32> = rows.iter().map(|row| row.id).collect();
    let verses: Vec<(i32, String)> = within(
        "stream_poem_batch",
        poem_verses::table
            .inner_join(verses::table)
            .filter(poem_verses::poem_id.eq_any(&ids))
            .order((poem_verses::poem_id.asc(), poem_verses::position.asc()))
            .select((poem_verses::poem_id, verses::content))
            .load(&mut conn),
    )
    .await?;
    let viewer_counts: HashMap<i32, i32> = within(
        "stream_poem_batch",
        poem_popularity::table
            .filter(poem_popularity::poem_id.eq_any(&ids))
            .select((poem_popularity::poem_id, poem_popularity::viewer_count))
            .load(&mut conn),
    )
    .await?
    .into_iter()
    .collect();
    let english_translation = list_english_translations(conn, &rows).await?;
    Ok(to_corpus_poems(
        rows,
        verses,
        &viewer_counts,
        english_translation,
    ))
}

async fn list_english_translations(
    mut conn: &AsyncPgConnection,
    rows: &[PoemRow],
) -> Result<EnglishTranslation, IndexerError> {
    let ids: Vec<i32> = rows.iter().map(|row| row.id).collect();
    let poet_ids: Vec<i32> = rows.iter().map(|row| row.poet_id).collect();
    let titles: Vec<(i32, String)> = within(
        "stream_poem_batch",
        poem_translations::table
            .filter(poem_translations::locale.eq(ENGLISH_LOCALE))
            .filter(poem_translations::poem_id.eq_any(&ids))
            .select((poem_translations::poem_id, poem_translations::title))
            .load(&mut conn),
    )
    .await?;
    let verses: Vec<(i32, String)> = within(
        "stream_poem_batch",
        poem_translation_verses::table
            .filter(poem_translation_verses::locale.eq(ENGLISH_LOCALE))
            .filter(poem_translation_verses::poem_id.eq_any(&ids))
            .order((
                poem_translation_verses::poem_id.asc(),
                poem_translation_verses::position.asc(),
            ))
            .select((
                poem_translation_verses::poem_id,
                poem_translation_verses::content,
            ))
            .load(&mut conn),
    )
    .await?;
    let poet_names: Vec<(i32, String)> = within(
        "stream_poem_batch",
        poet_translations::table
            .filter(poet_translations::locale.eq(ENGLISH_LOCALE))
            .filter(poet_translations::poet_id.eq_any(&poet_ids))
            .select((poet_translations::poet_id, poet_translations::name))
            .load(&mut conn),
    )
    .await?;
    Ok(EnglishTranslation {
        titles: titles.into_iter().collect(),
        verses,
        poet_names: poet_names.into_iter().collect(),
    })
}

async fn count_poems(mut conn: &AsyncPgConnection) -> Result<i64, IndexerError> {
    within(
        "count_poems",
        poems::table
            .filter(not(poems::is_hidden))
            .count()
            .get_result(&mut conn),
    )
    .await
}

async fn stream_poet_batch(
    mut conn: &AsyncPgConnection,
    after_id: i32,
    limit: i64,
) -> Result<Vec<CorpusPoet>, IndexerError> {
    let rows: Vec<PoetRow> = within(
        "stream_poet_batch",
        poets::table
            .inner_join(eras::table.on(eras::id.eq(poets::era_id)))
            .left_join(poet_stats::table.on(poet_stats::slug.eq(poets::slug.nullable())))
            .filter(poets::id.gt(after_id))
            .filter(not(poets::is_hidden))
            .order(poets::id.asc())
            .limit(limit)
            .select(PoetRow::as_select())
            .load(&mut conn),
    )
    .await?;
    let ids: Vec<i32> = rows.iter().map(|row| row.id).collect();
    let english: Vec<(i32, String, Option<String>)> = within(
        "stream_poet_batch",
        poet_translations::table
            .filter(poet_translations::locale.eq(ENGLISH_LOCALE))
            .filter(poet_translations::poet_id.eq_any(&ids))
            .select((
                poet_translations::poet_id,
                poet_translations::name,
                poet_translations::nickname,
            ))
            .load(&mut conn),
    )
    .await?;
    let mut english: HashMap<i32, (String, Option<String>)> = english
        .into_iter()
        .map(|(poet_id, name, nickname)| (poet_id, (name, nickname)))
        .collect();
    rows.into_iter()
        .map(|row| {
            let (name_en, nickname_en) = english.remove(&row.id).unwrap_or_default();
            Ok(CorpusPoet {
                name_en,
                nickname_en: nickname_en.unwrap_or_default(),
                poem_count: i32::try_from(row.poem_count.unwrap_or(0)).map_err(|_| {
                    IndexerError::Postgres(format!(
                        "stream_poet_batch: poet {} poem count out of range",
                        row.id
                    ))
                })?,
                id: row.id,
                slug: row.slug,
                name: row.name,
                nickname: row.nickname.unwrap_or_default(),
                era_name: row.era_name,
                era_slug: row.era_slug,
            })
        })
        .collect()
}

#[async_trait]
impl Corpus for PgCorpus {
    async fn count_poems(&self) -> Result<i64, IndexerError> {
        count_poems(&self.conn).await
    }

    async fn list_poems_after(
        &self,
        after_id: i32,
        limit: i64,
    ) -> Result<Vec<CorpusPoem>, IndexerError> {
        stream_poem_batch(&self.conn, after_id, limit).await
    }

    async fn list_poets_after(
        &self,
        after_id: i32,
        limit: i64,
    ) -> Result<Vec<CorpusPoet>, IndexerError> {
        stream_poet_batch(&self.conn, after_id, limit).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(id: i32, variant_of_id: Option<i32>) -> PoemRow {
        PoemRow {
            id,
            slug: format!("poem-{id}"),
            title: String::new(),
            poet_id: 0,
            poet_name: String::new(),
            poet_slug: String::new(),
            poet_has_avatar: false,
            poet_is_anonymous: false,
            era_name: String::new(),
            era_slug: String::new(),
            meter_name: String::new(),
            meter_slug: String::new(),
            theme_slug: String::new(),
            rhyme_slug: String::new(),
            poem_type_slug: String::new(),
            collection_slug: None,
            collection_name: None,
            poet_poem_count: None,
            variant_of_id,
        }
    }

    #[test]
    fn a_poem_carries_its_english_title_verses_and_poet_name_when_they_exist() {
        let mut translated = row(1, None);
        translated.poet_id = 5;
        let english_translation = EnglishTranslation {
            titles: HashMap::from([(1, "Halt".to_string())]),
            verses: vec![(1, "first".into()), (1, "second".into())],
            poet_names: HashMap::from([(5, "Imru al-Qais".to_string())]),
        };
        let corpus_poems = to_corpus_poems(
            vec![translated, row(2, Some(1))],
            Vec::new(),
            &HashMap::new(),
            english_translation,
        );
        assert_eq!(
            (
                corpus_poems[0].title_en.as_str(),
                corpus_poems[0].content_en.as_str(),
                corpus_poems[0].poet_name_en.as_str()
            ),
            ("Halt", "first\nsecond", "Imru al-Qais")
        );
        assert_eq!(
            (
                corpus_poems[1].title_en.as_str(),
                corpus_poems[1].content_en.as_str()
            ),
            ("", "")
        );
    }

    #[test]
    fn a_poem_with_no_verses_gets_an_empty_content_string() {
        let corpus_poems = to_corpus_poems(
            vec![row(1, None)],
            vec![(2, "other".into())],
            &HashMap::new(),
            EnglishTranslation::default(),
        );
        assert_eq!(corpus_poems[0].content, "");
    }

    #[test]
    fn verses_join_with_a_newline_in_the_order_they_are_read_and_keep_empty_ones() {
        let verses = vec![(1, "a".into()), (1, String::new()), (1, "b".into())];
        assert_eq!(
            to_corpus_poems(
                vec![row(1, None)],
                verses,
                &HashMap::new(),
                EnglishTranslation::default()
            )[0]
            .content,
            "a\n\nb"
        );
    }

    #[test]
    fn a_variant_carries_the_id_of_its_primary() {
        let corpus_poems = to_corpus_poems(
            vec![row(1, None), row(2, Some(1))],
            Vec::new(),
            &HashMap::new(),
            EnglishTranslation::default(),
        );
        assert_eq!(
            (corpus_poems[0].primary_id, corpus_poems[0].is_primary),
            (1, true)
        );
        assert_eq!(
            (corpus_poems[1].primary_id, corpus_poems[1].is_primary),
            (1, false)
        );
    }

    #[test]
    fn a_poem_gets_its_viewer_count_and_an_unviewed_poem_gets_none() {
        let corpus_poems = to_corpus_poems(
            vec![row(1, None), row(2, None)],
            Vec::new(),
            &HashMap::from([(1, 40)]),
            EnglishTranslation::default(),
        );
        assert_eq!(
            (corpus_poems[0].viewer_count, corpus_poems[1].viewer_count),
            (Some(40), None)
        );
    }

    #[test]
    fn a_poem_outside_any_collection_gets_an_empty_collection_slug() {
        assert_eq!(
            to_corpus_poems(
                vec![row(1, None)],
                Vec::new(),
                &HashMap::new(),
                EnglishTranslation::default()
            )[0]
            .collection_slug,
            ""
        );
    }

    async fn count_poets(mut conn: &AsyncPgConnection) -> Result<i64, IndexerError> {
        within(
            "count_poets",
            poets::table
                .filter(not(poets::is_hidden))
                .count()
                .get_result(&mut conn),
        )
        .await
    }

    #[expect(clippy::print_stderr, reason = "the skip notice goes to stderr")]
    async fn database() -> Option<PgCorpus> {
        let Ok(url) = std::env::var("QAFIYAH_TEST_DATABASE_URL") else {
            eprintln!("skipping: QAFIYAH_TEST_DATABASE_URL is not set");
            return None;
        };
        Some(connect(&url).await.expect("the corpus database"))
    }

    #[tokio::test]
    async fn streamed_poets_add_up_to_the_poet_count_in_id_order() {
        let Some(corpus) = database().await else {
            return;
        };
        let mut cursor = 0;
        let mut streamed = 0_i64;
        loop {
            let batch = corpus
                .list_poets_after(cursor, 1000)
                .await
                .expect("a batch");
            let Some(last) = batch.last() else { break };
            assert!(batch.iter().all(|poet| poet.id > cursor));
            assert!(batch.windows(2).all(|pair| pair[0].id < pair[1].id));
            cursor = last.id;
            streamed += i64::try_from(batch.len()).expect("a small batch");
        }
        assert_eq!(streamed, count_poets(&corpus.conn).await.expect("a count"));
    }

    #[tokio::test]
    async fn a_poem_streams_with_its_viewer_count() {
        let Some(corpus) = database().await else {
            return;
        };
        let mut conn = &corpus.conn;
        let viewed: Option<(i32, i32)> = poem_popularity::table
            .inner_join(poems::table)
            .filter(not(poems::is_hidden))
            .select((poem_popularity::poem_id, poem_popularity::viewer_count))
            .first(&mut conn)
            .await
            .optional()
            .expect("a viewed poem lookup");
        if let Some((id, viewer_count)) = viewed {
            let batch = corpus.list_poems_after(id - 1, 1).await.expect("a batch");
            assert_eq!(
                (batch[0].id, batch[0].viewer_count),
                (id, Some(viewer_count))
            );
        }
    }

    #[tokio::test]
    async fn a_hidden_poem_is_skipped_and_a_variant_streams_with_its_primary() {
        let Some(corpus) = database().await else {
            return;
        };
        let mut conn = &corpus.conn;
        let hidden: Option<i32> = poems::table
            .filter(poems::is_hidden)
            .select(poems::id)
            .first(&mut conn)
            .await
            .optional()
            .expect("a hidden poem lookup");
        if let Some(hidden) = hidden {
            let batch = corpus
                .list_poems_after(hidden - 1, 1)
                .await
                .expect("a batch");
            assert!(batch.iter().all(|poem| poem.id != hidden));
        }
        let variant: Option<(i32, Option<i32>)> = poems::table
            .filter(poems::variant_of_id.is_not_null())
            .filter(not(poems::is_hidden))
            .select((poems::id, poems::variant_of_id))
            .first(&mut conn)
            .await
            .optional()
            .expect("a variant lookup");
        if let Some((id, Some(primary))) = variant {
            let batch = corpus.list_poems_after(id - 1, 1).await.expect("a batch");
            assert_eq!(batch[0].id, id);
            assert_eq!((batch[0].primary_id, batch[0].is_primary), (primary, false));
            assert!(!batch[0].content.is_empty());
        }
    }
}
