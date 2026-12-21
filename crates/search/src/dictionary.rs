use std::cell::RefCell;
use std::panic::{self, AssertUnwindSafe};
use std::path::Path;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use hunspell_rs::Hunspell;
use quick_cache::sync::Cache;

pub trait DictionaryStems: Send + Sync {
    fn longest_stem(&self, word: &str) -> Option<String>;
}

pub struct NoDictionary;

impl DictionaryStems for NoDictionary {
    fn longest_stem(&self, _word: &str) -> Option<String> {
        None
    }
}

const STEM_ANSWER_WAIT: Duration = Duration::from_secs(1);

type Job = (String, Sender<Option<String>>);

enum Stemmer {
    Workers(Mutex<Sender<Job>>),
    PerThread { affixes: String, words: String },
}

pub struct Dictionary {
    stemmer: Stemmer,
    cache: Cache<String, Option<String>>,
}

static HUNSPELL_LIFETIMES: Mutex<()> = Mutex::new(());

struct LockedHunspell(Option<Hunspell>);

impl LockedHunspell {
    fn new(affixes: &str, words: &str) -> Self {
        let _only_one = HUNSPELL_LIFETIMES
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        Self(Some(Hunspell::new(affixes, words)))
    }

    fn stem(&self, word: &str) -> Vec<String> {
        self.0
            .as_ref()
            .map(|hunspell| hunspell.stem(word))
            .unwrap_or_default()
    }
}

impl Drop for LockedHunspell {
    fn drop(&mut self) {
        let _only_one = HUNSPELL_LIFETIMES
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        drop(self.0.take());
    }
}

thread_local! {
    static THREAD_HUNSPELL: RefCell<Option<LockedHunspell>> = const { RefCell::new(None) };
}

fn longest(stems: Vec<String>) -> Option<String> {
    stems.into_iter().max_by(|a, b| {
        let character_count = |stem: &String| stem.chars().count();
        character_count(a)
            .cmp(&character_count(b))
            .then_with(|| a.cmp(b))
    })
}

fn stem_with(hunspell: &LockedHunspell, word: &str) -> Option<String> {
    panic::catch_unwind(AssertUnwindSafe(|| hunspell.stem(word)))
        .ok()
        .and_then(longest)
}

fn serve(affixes: &str, words: &str, loaded: &Sender<()>, jobs: &Arc<Mutex<Receiver<Job>>>) {
    let hunspell = LockedHunspell::new(affixes, words);
    if loaded.send(()).is_err() {
        return;
    }
    loop {
        let job = match jobs.lock() {
            Ok(receiver) => receiver.recv(),
            Err(_) => return,
        };
        let Ok((word, answer)) = job else {
            return;
        };
        if answer.send(stem_with(&hunspell, &word)).is_err() {
            continue;
        }
    }
}

fn dictionary_files(dir: &Path) -> Result<(String, String), String> {
    let affixes = dir.join("ar.aff");
    let words = dir.join("ar.dic");
    for file in [&affixes, &words] {
        if !file.is_file() {
            return Err(format!("the dictionary file {} is missing", file.display()));
        }
    }
    Ok((
        affixes.to_string_lossy().into_owned(),
        words.to_string_lossy().into_owned(),
    ))
}

impl Dictionary {
    pub fn open(dir: &Path, threads: usize, cached_words: usize) -> Result<Self, String> {
        let (affixes, words) = dictionary_files(dir)?;
        let (sender, receiver) = mpsc::channel::<Job>();
        let receiver = Arc::new(Mutex::new(receiver));
        let (loaded, all_loaded) = mpsc::channel::<()>();
        let threads = threads.max(1);
        for index in 0..threads {
            let (affixes, words, loaded, receiver) = (
                affixes.clone(),
                words.clone(),
                loaded.clone(),
                Arc::clone(&receiver),
            );
            thread::Builder::new()
                .name(format!("dictionary-{index}"))
                .spawn(move || serve(&affixes, &words, &loaded, &receiver))
                .map_err(|error| format!("starting a dictionary thread: {error}"))?;
        }
        drop(loaded);
        for _ in 0..threads {
            all_loaded
                .recv()
                .map_err(|_| "a dictionary thread stopped while loading".to_string())?;
        }
        Ok(Self {
            stemmer: Stemmer::Workers(Mutex::new(sender)),
            cache: Cache::new(cached_words.max(1)),
        })
    }

    pub fn open_per_thread(dir: &Path, cached_words: usize) -> Result<Self, String> {
        let (affixes, words) = dictionary_files(dir)?;
        Ok(Self {
            stemmer: Stemmer::PerThread { affixes, words },
            cache: Cache::new(cached_words.max(1)),
        })
    }

    fn ask(&self, word: &str) -> Option<String> {
        match &self.stemmer {
            Stemmer::Workers(jobs) => {
                let (answer, answered) = mpsc::channel();
                let sent = jobs
                    .lock()
                    .ok()
                    .map(|jobs| jobs.send((word.to_owned(), answer)).is_ok());
                if sent != Some(true) {
                    return None;
                }
                answered.recv_timeout(STEM_ANSWER_WAIT).ok().flatten()
            }
            Stemmer::PerThread { affixes, words } => THREAD_HUNSPELL.with(|cell| {
                let mut cell = cell.borrow_mut();
                let hunspell = cell.get_or_insert_with(|| LockedHunspell::new(affixes, words));
                stem_with(hunspell, word)
            }),
        }
    }
}

impl DictionaryStems for Dictionary {
    fn longest_stem(&self, word: &str) -> Option<String> {
        if word.contains('\0') {
            return None;
        }
        if let Some(found) = self.cache.get(word) {
            return found;
        }
        let stem = self.ask(word);
        self.cache.insert(word.to_owned(), stem.clone());
        stem
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dictionary_dir() -> std::path::PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("hunspell/ar")
    }

    fn one_thread() -> Dictionary {
        Dictionary::open(&dictionary_dir(), 1, 10).expect("the Ayaspell dictionary")
    }

    #[test]
    fn the_longest_stem_counts_characters_not_utf16_units() {
        assert_eq!(
            longest(vec!["\u{1F600}".to_string(), "ab".to_string()]),
            Some("ab".to_string())
        );
    }

    #[test]
    fn a_word_with_a_nul_byte_has_no_stem() {
        assert_eq!(one_thread().longest_stem("كتاب\0"), None);
    }

    #[test]
    fn a_panic_inside_hunspell_leaves_the_thread_serving() {
        let dictionary = one_thread();
        let before = dictionary.ask("الكتاب");
        assert!(before.is_some());
        assert_eq!(dictionary.ask("كتاب\0"), None);
        assert_eq!(dictionary.ask("الكتاب"), before);
    }

    #[test]
    fn a_worker_that_never_answers_gives_no_stem_after_the_answer_wait() {
        let (jobs, _unread) = mpsc::channel::<Job>();
        let dictionary = Dictionary {
            stemmer: Stemmer::Workers(Mutex::new(jobs)),
            cache: Cache::new(1),
        };
        let started = std::time::Instant::now();
        assert_eq!(dictionary.longest_stem("الكتاب"), None);
        assert!(started.elapsed() >= STEM_ANSWER_WAIT);
    }

    #[test]
    fn a_per_thread_dictionary_stems_like_the_worker_threads() {
        let workers = one_thread();
        let per_thread =
            Dictionary::open_per_thread(&dictionary_dir(), 10).expect("the Ayaspell dictionary");
        for word in ["الكتاب", "والشعراء", "قصيدة", "كتب"] {
            assert_eq!(per_thread.longest_stem(word), workers.longest_stem(word));
        }
    }

    #[test]
    fn a_per_thread_dictionary_answers_from_every_thread() {
        let dictionary =
            Dictionary::open_per_thread(&dictionary_dir(), 10).expect("the Ayaspell dictionary");
        let expected = dictionary.longest_stem("الكتاب");
        thread::scope(|scope| {
            let answers: Vec<_> = (0..4)
                .map(|_| scope.spawn(|| dictionary.longest_stem("الكتاب")))
                .collect();
            for answer in answers {
                assert_eq!(answer.join().ok().flatten(), expected);
            }
        });
    }
}
