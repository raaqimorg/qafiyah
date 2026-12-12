mod arabic;
mod build;
mod corpus;
mod docs;
mod error;
mod log;
mod pg;

use serde_json::json;

use crate::corpus::Progress;
use crate::error::IndexerError;
use qafiyah_search::{Analysis, Dictionary};

struct Env {
    database_url: String,
    index_dir: String,
    dictionary_dir: String,
    force: bool,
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
    Ok(Env {
        database_url: need("DATABASE_URL")?,
        index_dir: need("SEARCH_INDEX_DIR")?,
        dictionary_dir: need("SEARCH_DICTIONARY_DIR")?,
        force: lookup("SEARCH_INDEXER_FORCE").as_deref() == Some("true"),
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

#[expect(
    clippy::print_stdout,
    reason = "this batch job's output is its structured log"
)]
async fn run(env: &Env) -> Result<(), IndexerError> {
    let started = std::time::Instant::now();
    let threads = std::thread::available_parallelism().map_or(1, usize::from);
    let analysis = Analysis::load().map_err(IndexerError::Search)?;
    let rules = qafiyah_search::folding_rules().map_err(IndexerError::Search)?;
    let stems = Dictionary::open(
        std::path::Path::new(&env.dictionary_dir),
        threads,
        INDEXER_CACHED_WORDS,
    )
    .map_err(IndexerError::Search)?;
    let corpus = pg::connect(&env.database_url).await?;
    let built = build::rebuild(&build::Build {
        corpus: &corpus,
        root: std::path::Path::new(&env.index_dir),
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
    let env = match read_env() {
        Ok(env) => env,
        Err(e) => {
            eprintln!("{}", log::line("env", &e.to_string()));
            std::process::exit(1);
        }
    };

    if let Err(e) = run(&env).await {
        eprintln!("{}", log::line("boot", &e.to_string()));
        std::process::exit(1);
    }

    println!("{}", log::event("done", json!({})));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vars<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |name| {
            pairs
                .iter()
                .find(|(n, _)| *n == name)
                .map(|(_, v)| (*v).to_string())
        }
    }

    const ALL: [(&str, &str); 3] = [
        ("DATABASE_URL", "p"),
        ("SEARCH_INDEX_DIR", "/index"),
        ("SEARCH_DICTIONARY_DIR", "/dictionary"),
    ];

    #[test]
    fn the_environment_needs_the_database_and_both_directories() {
        let env = parse_env(vars(&ALL)).expect("an env");
        assert_eq!(env.index_dir, "/index");
        assert_eq!(env.dictionary_dir, "/dictionary");
        for missing in ALL.map(|(name, _)| name) {
            let rest: Vec<(&str, &str)> = ALL
                .iter()
                .copied()
                .filter(|(name, _)| *name != missing)
                .collect();
            assert_eq!(
                parse_env(vars(&rest)).err(),
                Some(IndexerError::Config(format!("{missing} is required")))
            );
        }
    }

    #[test]
    fn force_is_read_only_when_exactly_true() {
        for (value, force) in [("true", true), ("TRUE", false), ("1", false), ("", false)] {
            let mut pairs = ALL.to_vec();
            pairs.push(("SEARCH_INDEXER_FORCE", value));
            assert_eq!(
                parse_env(vars(&pairs)).expect("an env").force,
                force,
                "{value:?}"
            );
        }
        assert!(!parse_env(vars(&ALL)).expect("an env").force);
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
}
