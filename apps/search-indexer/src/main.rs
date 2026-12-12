mod arabic;
mod build;
mod docs;
mod error;
mod es;
mod log;
mod pg;
mod reindex;

use serde_json::json;

use crate::error::IndexerError;
use crate::es::Es;
use crate::reindex::{CorpusSource, Outcome, Plan, Progress, bootstrap};
use qafiyah_elasticsearch::{Schema, load as load_schema};
use qafiyah_search::{Analysis, Dictionary};

struct SearchEnv {
    index_dir: String,
    dictionary_dir: String,
}

struct ElasticsearchEnv {
    url: String,
    reader_password: String,
    monitor_password: String,
}

struct Env {
    database_url: String,
    force: bool,
    elasticsearch: Option<ElasticsearchEnv>,
    search: Option<SearchEnv>,
}

const INDEXER_CACHED_WORDS: usize = 300_000;

fn index_directories() -> [String; 2] {
    [
        format!(
            "{}-{}",
            qafiyah_search::IndexName::Poems.as_str(),
            qafiyah_search::schema_hash(&qafiyah_search::poems_schema().0)
        ),
        format!(
            "{}-{}",
            qafiyah_search::IndexName::Poets.as_str(),
            qafiyah_search::schema_hash(&qafiyah_search::poets_schema().0)
        ),
    ]
}

fn parse_env(lookup: impl Fn(&str) -> Option<String>) -> Result<Env, IndexerError> {
    let need =
        |key: &str| lookup(key).ok_or_else(|| IndexerError::Config(format!("{key} is required")));
    let engines = lookup("SEARCH_INDEXER_ENGINES");
    let runs = |engine: &str| {
        engines
            .as_deref()
            .is_none_or(|engines| engines.split(',').any(|name| name.trim() == engine))
    };
    Ok(Env {
        database_url: need("DATABASE_URL")?,
        force: lookup("SEARCH_INDEXER_FORCE").as_deref() == Some("true"),
        elasticsearch: if runs("elasticsearch") {
            Some(ElasticsearchEnv {
                url: need("ELASTICSEARCH_URL")?,
                reader_password: need("ES_READER_PASSWORD")?,
                monitor_password: need("ES_MONITOR_PASSWORD")?,
            })
        } else {
            None
        },
        search: match lookup("SEARCH_INDEX_DIR") {
            Some(index_dir) if runs("tantivy") => Some(SearchEnv {
                index_dir,
                dictionary_dir: lookup("SEARCH_DICTIONARY_DIR").ok_or_else(|| {
                    IndexerError::Config(
                        "SEARCH_DICTIONARY_DIR is required with SEARCH_INDEX_DIR".into(),
                    )
                })?,
            }),
            _ => None,
        },
    })
}

fn read_env() -> Result<Env, IndexerError> {
    parse_env(|key| std::env::var(key).ok())
}

#[expect(
    clippy::print_stdout,
    reason = "this batch job's output is its structured log"
)]
fn report(progress: Progress<'_>) {
    println!(
        "{}",
        log::event(
            "progress",
            json!({ "index": progress.index, "indexed": progress.indexed, "total": progress.total })
        )
    );
}

async fn run(env: &Env, schema: &Schema) -> Result<(), IndexerError> {
    if let Some(elasticsearch) = &env.elasticsearch {
        run_elasticsearch(env, elasticsearch, schema).await?;
    }
    if let Some(search) = &env.search {
        run_search_index(env, search, schema).await?;
    }
    Ok(())
}

#[expect(
    clippy::print_stdout,
    reason = "this batch job's output is its structured log"
)]
async fn run_search_index(
    env: &Env,
    search: &SearchEnv,
    schema: &Schema,
) -> Result<(), IndexerError> {
    let started = std::time::Instant::now();
    let threads = std::thread::available_parallelism().map_or(1, usize::from);
    let analysis = Analysis::load().map_err(IndexerError::Search)?;
    let stems = Dictionary::open(
        std::path::Path::new(&search.dictionary_dir),
        threads,
        INDEXER_CACHED_WORDS,
    )
    .map_err(IndexerError::Search)?;
    let corpus = pg::connect(&env.database_url).await?;
    let rules = qafiyah_elasticsearch::folding_rules(&schema.poems);
    let built = build::rebuild(&build::Build {
        corpus: &corpus,
        root: std::path::Path::new(&search.index_dir),
        analysis: &analysis,
        stems: &stems,
        rules: &rules,
        threads,
        force: env.force,
        progress: &report,
    })
    .await?;
    if let build::Built::Rebuilt { poems, poets } = built {
        println!(
            "{}",
            log::event(
                "search_index",
                json!({ "poems": poems, "poets": poets, "seconds": started.elapsed().as_secs() })
            )
        );
    }
    Ok(())
}

#[expect(
    clippy::print_stdout,
    reason = "this batch job's output is its structured log"
)]
async fn run_elasticsearch(
    env: &Env,
    elasticsearch: &ElasticsearchEnv,
    schema: &Schema,
) -> Result<(), IndexerError> {
    let started = std::time::Instant::now();
    let es = Es::new(&elasticsearch.url)?;
    let outcome = bootstrap(
        &es,
        &Plan {
            schema,
            reader_password: &elasticsearch.reader_password,
            monitor_password: &elasticsearch.monitor_password,
            force: env.force,
        },
        || async {
            let corpus: Box<dyn CorpusSource> = Box::new(pg::connect(&env.database_url).await?);
            Ok(corpus)
        },
        &report,
    )
    .await?;
    if let Outcome::Rebuilt {
        poems: (poems_index, poems_count),
        poets: (poets_index, poets_count),
    } = outcome
    {
        println!(
            "{}",
            log::event(
                "reindex",
                json!({
                    "poems": { "index": poems_index, "count": poems_count },
                    "poets": { "index": poets_index, "count": poets_count },
                    "seconds": started.elapsed().as_secs()
                })
            )
        );
    }
    Ok(())
}

#[expect(
    clippy::print_stdout,
    reason = "this batch job's output is its structured log"
)]
#[expect(
    clippy::print_stderr,
    reason = "fatal errors go to stderr before a non-zero exit"
)]
#[tokio::main]
async fn main() {
    if std::env::args().nth(1).as_deref() == Some("dirs") {
        for name in index_directories() {
            println!("{name}");
        }
        return;
    }
    let schema = load_schema();
    let env = match read_env() {
        Ok(env) => env,
        Err(e) => {
            eprintln!("{}", log::line("env", &e.to_string()));
            std::process::exit(1);
        }
    };

    if let Err(e) = run(&env, &schema).await {
        eprintln!("{}", log::line("boot", &e.to_string()));
        std::process::exit(1);
    }

    println!("{}", log::event("done", json!({})));
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::*;
    use crate::reindex::{CorpusSource, Ctx, IndexStore, Target, reindex};

    fn vars<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |name| {
            pairs
                .iter()
                .find(|(n, _)| *n == name)
                .map(|(_, v)| (*v).to_string())
        }
    }

    #[test]
    fn the_search_index_runs_only_with_both_directories_and_the_engines_default_to_both() {
        let base = [
            ("DATABASE_URL", "p"),
            ("ELASTICSEARCH_URL", "e"),
            ("ES_READER_PASSWORD", "x"),
            ("ES_MONITOR_PASSWORD", "m"),
        ];
        let plain = parse_env(vars(&base)).expect("an env");
        assert!(plain.search.is_none());
        assert!(plain.elasticsearch.is_some());
        let mut with_index = base.to_vec();
        with_index.extend([
            ("SEARCH_INDEX_DIR", "/index"),
            ("SEARCH_DICTIONARY_DIR", "/dictionary"),
        ]);
        let both = parse_env(vars(&with_index)).expect("an env");
        assert_eq!(
            both.search.as_ref().map(|search| search.index_dir.as_str()),
            Some("/index")
        );
        assert!(both.elasticsearch.is_some());
        with_index.push(("SEARCH_INDEXER_ENGINES", "tantivy"));
        let only = parse_env(vars(&with_index)).expect("an env");
        assert!(only.elasticsearch.is_none() && only.search.is_some());
        let mut no_dictionary = base.to_vec();
        no_dictionary.push(("SEARCH_INDEX_DIR", "/index"));
        assert_eq!(
            parse_env(vars(&no_dictionary)).err(),
            Some(IndexerError::Config(
                "SEARCH_DICTIONARY_DIR is required with SEARCH_INDEX_DIR".into()
            ))
        );
    }

    #[test]
    fn the_engines_list_picks_each_engine_and_only_a_running_engine_needs_its_values() {
        let index = [
            ("DATABASE_URL", "p"),
            ("SEARCH_INDEX_DIR", "/index"),
            ("SEARCH_DICTIONARY_DIR", "/dictionary"),
        ];
        let mut tantivy = index.to_vec();
        tantivy.push(("SEARCH_INDEXER_ENGINES", "tantivy"));
        let only_tantivy = parse_env(vars(&tantivy)).expect("an env without Elasticsearch values");
        assert!(only_tantivy.elasticsearch.is_none() && only_tantivy.search.is_some());
        let mut elasticsearch = index.to_vec();
        elasticsearch.extend([
            ("SEARCH_INDEXER_ENGINES", "elasticsearch"),
            ("ELASTICSEARCH_URL", "e"),
            ("ES_READER_PASSWORD", "x"),
            ("ES_MONITOR_PASSWORD", "m"),
        ]);
        let only_elasticsearch = parse_env(vars(&elasticsearch)).expect("an env");
        assert!(only_elasticsearch.elasticsearch.is_some() && only_elasticsearch.search.is_none());
    }

    #[test]
    fn the_directories_are_the_index_name_and_the_schema_hash_of_each_index() {
        let names = index_directories();
        assert_eq!(
            names,
            [
                format!(
                    "poems-{}",
                    qafiyah_search::schema_hash(&qafiyah_search::poems_schema().0)
                ),
                format!(
                    "poets-{}",
                    qafiyah_search::schema_hash(&qafiyah_search::poets_schema().0)
                ),
            ]
        );
    }

    #[test]
    fn the_environment_needs_four_values_and_reads_force_only_when_exactly_true() {
        let env = parse_env(vars(&[
            ("DATABASE_URL", "p"),
            ("ELASTICSEARCH_URL", "e"),
            ("ES_READER_PASSWORD", "x"),
            ("ES_MONITOR_PASSWORD", "m"),
            ("SEARCH_INDEXER_FORCE", "True"),
        ]))
        .expect("an env");
        assert!(!env.force, "only the exact string true is true");
        let forced = parse_env(vars(&[
            ("DATABASE_URL", "p"),
            ("ELASTICSEARCH_URL", "e"),
            ("ES_READER_PASSWORD", "x"),
            ("ES_MONITOR_PASSWORD", "m"),
            ("SEARCH_INDEXER_FORCE", "true"),
        ]))
        .expect("an env");
        assert!(forced.force);
        for missing in [
            "DATABASE_URL",
            "ELASTICSEARCH_URL",
            "ES_READER_PASSWORD",
            "ES_MONITOR_PASSWORD",
        ] {
            let pairs: Vec<(&str, &str)> = [
                ("DATABASE_URL", "p"),
                ("ELASTICSEARCH_URL", "e"),
                ("ES_READER_PASSWORD", "x"),
                ("ES_MONITOR_PASSWORD", "m"),
            ]
            .into_iter()
            .filter(|(n, _)| *n != missing)
            .collect();
            assert_eq!(
                parse_env(vars(&pairs)).err(),
                Some(IndexerError::Config(format!("{missing} is required")))
            );
        }
    }

    async fn searchable_segments(admin_url: &str, alias: &str) -> u64 {
        let report: Value = qafiyah_elasticsearch::Endpoint::new(admin_url)
            .expect("an Elasticsearch endpoint")
            .request(reqwest::Method::GET, &format!("/{alias}/_segments"))
            .send()
            .await
            .expect("the segments report")
            .json()
            .await
            .expect("a segments report");
        report["indices"]
            .as_object()
            .into_iter()
            .flat_map(|indices| indices.values())
            .filter_map(|index| index["shards"].as_object())
            .flat_map(|shards| shards.values())
            .filter_map(Value::as_array)
            .flatten()
            .filter_map(|copy| copy["num_search_segments"].as_u64())
            .sum()
    }

    #[expect(clippy::print_stderr, reason = "the skip notice goes to stderr")]
    fn database_and_admin_urls() -> Option<(String, String)> {
        let (Ok(database_url), Ok(admin_url)) = (
            std::env::var("QAFIYAH_TEST_DATABASE_URL"),
            std::env::var("QAFIYAH_TEST_ELASTICSEARCH_ADMIN_URL"),
        ) else {
            eprintln!(
                "skipping: QAFIYAH_TEST_DATABASE_URL and QAFIYAH_TEST_ELASTICSEARCH_ADMIN_URL are not set"
            );
            return None;
        };
        Some((database_url, admin_url))
    }

    fn scratch_alias(test: &str) -> String {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        format!("test-guard-poets-{test}-{}-{nanos}", std::process::id())
    }

    async fn aliased_indices(admin_url: &str, alias: &str) -> Vec<String> {
        let report: Value = qafiyah_elasticsearch::Endpoint::new(admin_url)
            .expect("an Elasticsearch endpoint")
            .request(reqwest::Method::GET, &format!("/_alias/{alias}"))
            .send()
            .await
            .expect("the alias report")
            .json()
            .await
            .expect("an alias report");
        report
            .as_object()
            .map(|indices| indices.keys().cloned().collect())
            .unwrap_or_default()
    }

    #[tokio::test]
    async fn a_reindex_puts_the_alias_on_one_merged_segment_even_when_writing_split_the_index() {
        let Some((database_url, admin_url)) = database_and_admin_urls() else {
            return;
        };
        let schema = load_schema();
        let mut definition = schema.poets.clone();
        definition["settings"]["index.translog.flush_threshold_size"] = json!("1kb");
        let es = Es::new(&admin_url).expect("an Elasticsearch endpoint");
        let corpus = pg::connect(&database_url)
            .await
            .expect("the corpus database");
        let poets = corpus.count(false).await.expect("a poet count");
        let rules = qafiyah_elasticsearch::folding_rules(&schema.poems);
        let ctx = Ctx {
            index: &es,
            corpus: &corpus,
            batch_size: usize::try_from(poets)
                .expect("a count")
                .div_ceil(20)
                .max(10),
            bulk_concurrency: 2,
            rules: &rules,
            progress: &|_| {},
        };
        let alias = scratch_alias("merged");
        let prefix = format!("{alias}_v");

        let outcome = reindex(
            &ctx,
            &Target {
                alias: &alias,
                prefix: &prefix,
                body: &definition,
                is_poems: false,
            },
        )
        .await;
        let segments = searchable_segments(&admin_url, &alias).await;
        let searchable = es.alias_count(&alias).await;
        if let Ok((index, _)) = &outcome {
            es.delete_index_quietly(index).await;
        }

        let (_, indexed) = outcome.expect("a reindex");
        assert_eq!(i64::try_from(indexed), Ok(poets));
        assert_eq!(searchable, Ok(Some(u64::try_from(poets).expect("a count"))));
        assert_eq!(segments, 1, "the alias must point at one merged segment");
    }

    #[tokio::test]
    async fn a_reindex_that_fails_leaves_searches_on_the_index_they_were_reading_and_removes_its_own()
     {
        let Some((database_url, admin_url)) = database_and_admin_urls() else {
            return;
        };
        let schema = load_schema();
        let es = Es::new(&admin_url).expect("an Elasticsearch endpoint");
        let corpus = pg::connect(&database_url)
            .await
            .expect("the corpus database");
        let rules = qafiyah_elasticsearch::folding_rules(&schema.poems);
        let ctx = Ctx {
            index: &es,
            corpus: &corpus,
            batch_size: 1000,
            bulk_concurrency: 2,
            rules: &rules,
            progress: &|_| {},
        };
        let alias = scratch_alias("rejected");
        let prefix = format!("{alias}_v");
        let mut rejecting = schema.poets.clone();
        rejecting["mappings"]["properties"]
            .as_object_mut()
            .expect("the poet fields")
            .remove("nameSort");

        let served = reindex(
            &ctx,
            &Target {
                alias: &alias,
                prefix: &prefix,
                body: &schema.poets,
                is_poems: false,
            },
        )
        .await;
        let failed = reindex(
            &ctx,
            &Target {
                alias: &alias,
                prefix: &prefix,
                body: &rejecting,
                is_poems: false,
            },
        )
        .await;
        let aliased = aliased_indices(&admin_url, &alias).await;
        let left = es.list_indices_for_alias(&prefix).await;
        for index in left.iter().flatten() {
            es.delete_index_quietly(index).await;
        }

        let (served, _) = served.expect("the first reindex");
        assert!(
            failed.as_ref().is_err_and(|error| error
                .to_string()
                .contains("dynamic introduction of [nameSort]")),
            "{failed:?}"
        );
        assert_eq!(aliased, std::slice::from_ref(&served));
        assert_eq!(left, Ok(vec![served]));
    }
}
