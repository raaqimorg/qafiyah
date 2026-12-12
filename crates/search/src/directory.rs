use std::path::{Path, PathBuf};
use std::time::SystemTime;

use tantivy::Index;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IndexName {
    Poems,
    Poets,
}

impl IndexName {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Poems => "poems",
            Self::Poets => "poets",
        }
    }
}

pub fn index_path(root: &Path, name: IndexName, hash: &str) -> PathBuf {
    root.join(format!("{}-{hash}", name.as_str()))
}

pub fn open_for_search(root: &Path, name: IndexName, hash: &str) -> Result<Index, String> {
    let path = index_path(root, name, hash);
    if !path.join("meta.json").is_file() {
        return Err(format!(
            "the search index {} is missing: run the search indexer first",
            path.display()
        ));
    }
    Index::open_in_dir(&path).map_err(|error| format!("{}: {error}", path.display()))
}

fn modified(path: &Path) -> SystemTime {
    path.metadata()
        .and_then(|metadata| metadata.modified())
        .unwrap_or(SystemTime::UNIX_EPOCH)
}

pub fn stale_directories(root: &Path, name: IndexName, current_hash: &str) -> Vec<PathBuf> {
    let prefix = format!("{}-", name.as_str());
    let current = index_path(root, name, current_hash);
    let mut others: Vec<PathBuf> = std::fs::read_dir(root)
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .map(|entry| entry.path())
                .filter(|path| {
                    path.is_dir()
                        && *path != current
                        && path
                            .file_name()
                            .and_then(|file| file.to_str())
                            .is_some_and(|file| file.starts_with(&prefix))
                })
                .collect()
        })
        .unwrap_or_default();
    others.sort_by_key(|path| std::cmp::Reverse(modified(path)));
    others.into_iter().skip(1).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_index_fails_to_open_and_names_its_directory() {
        let root = tempfile::tempdir().expect("a temporary directory");
        let Err(error) = open_for_search(root.path(), IndexName::Poems, "abc") else {
            panic!("a missing index opened");
        };
        assert!(error.contains("poems-abc"), "{error}");
    }

    #[test]
    fn the_newest_other_directory_stays_and_older_ones_go() {
        let root = tempfile::tempdir().expect("a temporary directory");
        for (hash, pause) in [("old", true), ("previous", false), ("current", false)] {
            std::fs::create_dir(index_path(root.path(), IndexName::Poems, hash))
                .expect("a directory");
            if pause {
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
        }
        std::fs::create_dir(root.path().join("poets-old")).expect("a directory");
        let stale = stale_directories(root.path(), IndexName::Poems, "current");
        assert_eq!(
            stale,
            vec![index_path(root.path(), IndexName::Poems, "old")]
        );
    }
}
