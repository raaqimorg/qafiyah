use std::path::Path;

use qafiyah_search::{
    Analysis, DictionaryStems, IndexName, Poem, PoemSource, Poet, PoetSource, index_hash,
    index_path, poem_document, poems_schema, poet_document, poets_schema, stale_directories,
};
use tantivy::directory::MmapDirectory;
use tantivy::indexer::NoMergePolicy;
use tantivy::schema::Schema;
use tantivy::{Index, IndexWriter, TantivyDocument};

use crate::corpus::{Corpus, Progress};
use crate::docs::{PoemDoc, PoetDoc, to_poem_doc, to_poet_doc};
use crate::error::IndexerError;

const WRITER_MEMORY_BYTES: usize = 96 * 1024 * 1024;
const WRITER_THREAD_MIN_BYTES: usize = 15_000_000;

fn writer_threads(threads: usize) -> usize {
    threads.clamp(1, WRITER_MEMORY_BYTES / WRITER_THREAD_MIN_BYTES)
}
const BATCH_SIZE: i64 = 2_000;
const PROGRESS_INTERVAL: usize = 10_000;

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Outcome {
    Skipped,
    Reindexed { poems: usize, poets: usize },
}

pub(crate) struct Reindex<'a> {
    pub corpus: &'a dyn Corpus,
    pub root: &'a Path,
    pub analysis: &'a Analysis,
    pub stems: &'a dyn DictionaryStems,
    pub rules: &'a [(String, String)],
    pub threads: usize,
    pub force: bool,
    pub progress: &'a (dyn Fn(Progress<'_>) + Sync),
}

fn index_error(error: impl std::fmt::Display) -> IndexerError {
    IndexerError::Index(error.to_string())
}

fn poem(doc: PoemDoc) -> Poem {
    Poem {
        id: i64::from(doc.id),
        title: doc.title,
        poet_name: doc.poet_name,
        theme_slug: doc.theme_slug,
        rhyme_slug: doc.rhyme_slug,
        poem_type_slug: doc.poem_type_slug,
        collection_slug: doc.collection_slug,
        collection_name: doc.collection_name,
        poet_poems_count: doc.poet_poems_count,
        primary_id: i64::from(doc.primary_id),
        is_primary: doc.is_primary,
        viewers: doc.viewers.map(i64::from),
        title_en: doc.title_en,
        poet_name_en: doc.poet_name_en,
        source: PoemSource {
            slug: doc.slug,
            title_display: doc.title_display,
            content: doc.content,
            poet_name_display: doc.poet_name_display,
            poet_slug: doc.poet_slug,
            poet_has_avatar: doc.poet_has_avatar,
            poet_is_anonymous: doc.poet_is_anonymous,
            meter_name: doc.meter_name,
            meter_slug: doc.meter_slug,
            era_name: doc.era_name,
            era_slug: doc.era_slug,
            content_en: doc.content_en,
        },
    }
}

fn poet(doc: PoetDoc) -> Poet {
    Poet {
        name: doc.name,
        nickname: doc.nickname,
        name_en: doc.name_en,
        nickname_en: doc.nickname_en,
        source: PoetSource {
            id: i64::from(doc.id),
            slug: doc.slug,
            name_display: doc.name_display,
            name_sort: doc.name_sort,
            era_name: doc.era_name,
            era_slug: doc.era_slug,
            poems_count: i64::from(doc.poems_count),
        },
    }
}

fn holds_documents(path: &Path) -> bool {
    path.join("meta.json").is_file()
        && Index::open_in_dir(path)
            .and_then(|index| index.reader())
            .is_ok_and(|reader| reader.searcher().num_docs() > 0)
}

fn in_parallel<T: Sync>(
    items: &[T],
    threads: usize,
    make: impl Fn(&T) -> TantivyDocument + Sync,
) -> Vec<TantivyDocument> {
    let size = items.len().div_ceil(threads.max(1)).max(1);
    std::thread::scope(|scope| {
        let handles: Vec<_> = items
            .chunks(size)
            .map(|chunk| scope.spawn(|| chunk.iter().map(&make).collect::<Vec<_>>()))
            .collect();
        handles
            .into_iter()
            .flat_map(|handle| handle.join().unwrap_or_default())
            .collect()
    })
}

async fn write_poems(reindex: &Reindex<'_>, writer: &IndexWriter) -> Result<usize, IndexerError> {
    let (_, fields) = poems_schema();
    let expected = reindex.corpus.count_poems().await?;
    let (mut cursor, mut total) = (0_i32, 0_usize);
    loop {
        let corpus_poems = reindex.corpus.list_poems_after(cursor, BATCH_SIZE).await?;
        let Some(last) = corpus_poems.last() else {
            break;
        };
        cursor = last.id;
        let poems: Vec<Poem> = corpus_poems
            .into_iter()
            .map(|row| poem(to_poem_doc(row)))
            .collect();
        let documents = in_parallel(&poems, reindex.threads, |poem| {
            poem_document(&fields, poem, reindex.analysis, reindex.stems)
        });
        let before = total;
        for document in documents {
            writer.add_document(document).map_err(index_error)?;
            total = total.saturating_add(1);
        }
        if before / PROGRESS_INTERVAL != total / PROGRESS_INTERVAL {
            (reindex.progress)(Progress {
                index_name: "poems",
                indexed_count: total,
                total_count: expected,
            });
        }
    }
    Ok(total)
}

async fn write_poets(reindex: &Reindex<'_>, writer: &IndexWriter) -> Result<usize, IndexerError> {
    let (_, fields) = poets_schema();
    let (mut cursor, mut total) = (0_i32, 0_usize);
    loop {
        let corpus_poets = reindex.corpus.list_poets_after(cursor, BATCH_SIZE).await?;
        let Some(last) = corpus_poets.last() else {
            break;
        };
        cursor = last.id;
        for corpus_poet in corpus_poets {
            let poet = poet(to_poet_doc(corpus_poet, reindex.rules));
            writer
                .add_document(poet_document(
                    &fields,
                    &poet,
                    reindex.analysis,
                    reindex.stems,
                ))
                .map_err(index_error)?;
            total = total.saturating_add(1);
        }
    }
    Ok(total)
}

async fn reindex_one(
    reindex: &Reindex<'_>,
    name: IndexName,
    schema: Schema,
) -> Result<usize, IndexerError> {
    let hash = index_hash(&schema);
    let path = index_path(reindex.root, name, &hash);
    std::fs::create_dir_all(&path).map_err(index_error)?;
    let directory = MmapDirectory::open(&path).map_err(index_error)?;
    let index = Index::open_or_create(directory, schema).map_err(index_error)?;
    let mut writer: IndexWriter = index
        .writer_with_num_threads(writer_threads(reindex.threads), WRITER_MEMORY_BYTES)
        .map_err(index_error)?;
    writer.set_merge_policy(Box::new(NoMergePolicy));
    writer.delete_all_documents().map_err(index_error)?;
    let written = match name {
        IndexName::Poems => write_poems(reindex, &writer).await,
        IndexName::Poets => write_poets(reindex, &writer).await,
    };
    let count = match written {
        Ok(0) => Err(IndexerError::Index(format!(
            "the corpus has no {}: the index keeps its documents",
            name.as_str()
        ))),
        other => other,
    };
    let count = match count {
        Ok(count) => count,
        Err(error) => {
            writer.rollback().map_err(index_error)?;
            return Err(error);
        }
    };
    writer.commit().map_err(index_error)?;
    let segments = index.searchable_segment_ids().map_err(index_error)?;
    if segments.len() > 1 {
        writer.merge(&segments).wait().map_err(index_error)?;
    }
    writer.wait_merging_threads().map_err(index_error)?;
    let mut cleaner: IndexWriter = index
        .writer_with_num_threads(1, WRITER_MEMORY_BYTES)
        .map_err(index_error)?;
    cleaner
        .garbage_collect_files()
        .wait()
        .map_err(index_error)?;
    cleaner.commit().map_err(index_error)?;
    for stale in stale_directories(reindex.root, name, &hash) {
        std::fs::remove_dir_all(&stale).map_err(index_error)?;
    }
    Ok(count)
}

pub(crate) async fn run(reindex: &Reindex<'_>) -> Result<Outcome, IndexerError> {
    let (poems, poets) = (poems_schema().0, poets_schema().0);
    let current = [
        index_path(reindex.root, IndexName::Poems, &index_hash(&poems)),
        index_path(reindex.root, IndexName::Poets, &index_hash(&poets)),
    ];
    if !reindex.force && current.iter().all(|path| holds_documents(path)) {
        return Ok(Outcome::Skipped);
    }
    let poems = reindex_one(reindex, IndexName::Poems, poems).await?;
    let poets = reindex_one(reindex, IndexName::Poets, poets).await?;
    Ok(Outcome::Reindexed { poems, poets })
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use async_trait::async_trait;
    use qafiyah_search::NoDictionary;
    use tantivy::collector::Count;
    use tantivy::query::AllQuery;

    use super::*;
    use crate::docs::{CorpusPoem, CorpusPoet};

    struct MemoryCorpus {
        poems: Mutex<Vec<i32>>,
        poets: Vec<i32>,
    }

    fn corpus(
        poems: impl IntoIterator<Item = i32>,
        poets: impl IntoIterator<Item = i32>,
    ) -> MemoryCorpus {
        MemoryCorpus {
            poems: Mutex::new(poems.into_iter().collect()),
            poets: poets.into_iter().collect(),
        }
    }

    fn source(id: i32) -> CorpusPoem {
        CorpusPoem {
            id,
            slug: format!("poem-{id}"),
            title: format!("قصيدة {id}"),
            content: "قفا نبك من ذكرى حبيب*ومنزل".into(),
            poet_name: "امرؤ القيس".into(),
            poet_slug: "poet".into(),
            poet_has_avatar: false,
            poet_is_anonymous: false,
            era_name: "Era".into(),
            era_slug: "jahili".into(),
            meter_name: "Meter".into(),
            meter_slug: "meter".into(),
            theme_slug: "theme".into(),
            rhyme_slug: "rhyme".into(),
            poem_type_slug: "amudi".into(),
            collection_slug: String::new(),
            collection_name: String::new(),
            poet_poems_count: 1,
            primary_id: id,
            is_primary: true,
            viewers: None,
            title_en: String::new(),
            content_en: String::new(),
            poet_name_en: String::new(),
        }
    }

    #[async_trait]
    impl Corpus for MemoryCorpus {
        async fn count_poems(&self) -> Result<i64, IndexerError> {
            Ok(i64::try_from(self.poems.lock().expect("poems").len()).expect("a small corpus"))
        }
        async fn list_poems_after(
            &self,
            after_id: i32,
            limit: i64,
        ) -> Result<Vec<CorpusPoem>, IndexerError> {
            let poems = self.poems.lock().expect("poems").clone();
            if poems.contains(&-1) {
                return Err(IndexerError::Postgres("the database went away".into()));
            }
            Ok(poems
                .into_iter()
                .filter(|id| *id > after_id)
                .take(usize::try_from(limit).expect("a small limit"))
                .map(source)
                .collect())
        }
        async fn list_poets_after(
            &self,
            after_id: i32,
            limit: i64,
        ) -> Result<Vec<CorpusPoet>, IndexerError> {
            Ok(self
                .poets
                .iter()
                .filter(|id| **id > after_id)
                .take(usize::try_from(limit).expect("a small limit"))
                .map(|id| CorpusPoet {
                    id: *id,
                    slug: format!("poet-{id}"),
                    name: format!("شاعر {id}"),
                    nickname: String::new(),
                    era_name: "Era".into(),
                    era_slug: "jahili".into(),
                    poems_count: 1,
                    name_en: String::new(),
                    nickname_en: String::new(),
                })
                .collect())
        }
    }

    async fn run_job(
        corpus: &MemoryCorpus,
        root: &Path,
        force: bool,
    ) -> Result<Outcome, IndexerError> {
        run_on(corpus, root, force, 2).await
    }

    async fn run_on(
        corpus: &MemoryCorpus,
        root: &Path,
        force: bool,
        threads: usize,
    ) -> Result<Outcome, IndexerError> {
        let analysis = Analysis::load().expect("analysis");
        run(&Reindex {
            corpus,
            root,
            analysis: &analysis,
            stems: &NoDictionary,
            rules: &[],
            threads,
            force,
            progress: &|_| {},
        })
        .await
    }

    #[tokio::test]
    async fn a_host_with_many_cpus_still_gets_a_writer() {
        let root = tempfile::tempdir().expect("a directory");
        let outcome = run_on(&corpus(1..=5, 1..=3), root.path(), false, 32).await;
        assert_eq!(outcome, Ok(Outcome::Reindexed { poems: 5, poets: 3 }));
    }

    fn count(root: &Path, name: IndexName, schema: &Schema) -> usize {
        let path = index_path(root, name, &index_hash(schema));
        let index = Index::open_in_dir(path).expect("an index");
        index
            .reader()
            .expect("a reader")
            .searcher()
            .search(&AllQuery, &Count)
            .expect("a count")
    }

    #[tokio::test]
    async fn a_reindex_writes_every_poem_and_poet_into_the_directory_of_the_current_index_hash() {
        let root = tempfile::tempdir().expect("a directory");
        let outcome = run_job(&corpus(1..=5, 1..=3), root.path(), false).await;
        assert_eq!(outcome, Ok(Outcome::Reindexed { poems: 5, poets: 3 }));
        assert_eq!(count(root.path(), IndexName::Poems, &poems_schema().0), 5);
        assert_eq!(count(root.path(), IndexName::Poets, &poets_schema().0), 3);
    }

    #[tokio::test]
    async fn a_second_run_skips_and_a_forced_run_reindexes() {
        let root = tempfile::tempdir().expect("a directory");
        let source = corpus(1..=4, 1..=2);
        run_job(&source, root.path(), false)
            .await
            .expect("a first reindex");
        assert_eq!(
            run_job(&source, root.path(), false).await,
            Ok(Outcome::Skipped)
        );
        *source.poems.lock().expect("poems") = (1..=6).collect();
        assert_eq!(
            run_job(&source, root.path(), true).await,
            Ok(Outcome::Reindexed { poems: 6, poets: 2 })
        );
        assert_eq!(count(root.path(), IndexName::Poems, &poems_schema().0), 6);
    }

    #[tokio::test]
    async fn a_search_during_a_reindex_sees_the_old_documents_until_the_commit() {
        let root = tempfile::tempdir().expect("a directory");
        let source = corpus(1..=4, 1..=2);
        run_job(&source, root.path(), false)
            .await
            .expect("a first reindex");
        let path = index_path(
            root.path(),
            IndexName::Poems,
            &index_hash(&poems_schema().0),
        );
        let reader = Index::open_in_dir(path)
            .expect("an index")
            .reader_builder()
            .reload_policy(tantivy::ReloadPolicy::Manual)
            .try_into()
            .expect("a reader");
        let before = reader.searcher();
        *source.poems.lock().expect("poems") = (1..=7).collect();
        run_job(&source, root.path(), true)
            .await
            .expect("a reindex");
        assert_eq!(before.search(&AllQuery, &Count).expect("a count"), 4);
        reader.reload().expect("a reload");
        assert_eq!(
            reader
                .searcher()
                .search(&AllQuery, &Count)
                .expect("a count"),
            7
        );
    }

    #[tokio::test]
    async fn a_failed_reindex_leaves_the_old_documents_searchable() {
        let root = tempfile::tempdir().expect("a directory");
        let source = corpus(1..=4, 1..=2);
        run_job(&source, root.path(), false)
            .await
            .expect("a first reindex");
        *source.poems.lock().expect("poems") = vec![-1];
        assert!(run_job(&source, root.path(), true).await.is_err());
        assert_eq!(count(root.path(), IndexName::Poems, &poems_schema().0), 4);
    }

    #[tokio::test]
    async fn an_empty_corpus_is_an_error_not_an_empty_index() {
        let root = tempfile::tempdir().expect("a directory");
        let outcome = run_job(&corpus([], 1..=2), root.path(), false).await;
        assert!(
            matches!(outcome, Err(IndexerError::Index(_))),
            "{outcome:?}"
        );
    }
}
