use std::num::NonZeroUsize;
use std::panic::{self, AssertUnwindSafe};
use std::path::Path;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread;

use hunspell_rs::Hunspell;
use lru::LruCache;

pub trait DictionaryStems: Send + Sync {
    fn longest_stem(&self, word: &str) -> Option<String>;
}

pub struct NoDictionary;

impl DictionaryStems for NoDictionary {
    fn longest_stem(&self, _word: &str) -> Option<String> {
        None
    }
}

type Job = (String, Sender<Option<String>>);

pub struct Dictionary {
    jobs: Mutex<Sender<Job>>,
    cache: Mutex<LruCache<String, Option<String>>>,
}

fn longest(stems: Vec<String>) -> Option<String> {
    stems.into_iter().max_by(|a, b| {
        let character_count = |stem: &String| stem.chars().count();
        character_count(a)
            .cmp(&character_count(b))
            .then_with(|| a.cmp(b))
    })
}

fn serve(affixes: &str, words: &str, jobs: &Arc<Mutex<Receiver<Job>>>) {
    let hunspell = Hunspell::new(affixes, words);
    loop {
        let job = match jobs.lock() {
            Ok(receiver) => receiver.recv(),
            Err(_) => return,
        };
        let Ok((word, answer)) = job else {
            return;
        };
        let stems = panic::catch_unwind(AssertUnwindSafe(|| hunspell.stem(&word)));
        if answer.send(stems.ok().and_then(longest)).is_err() {
            continue;
        }
    }
}

impl Dictionary {
    pub fn open(dir: &Path, threads: usize, cached_words: usize) -> Result<Self, String> {
        let affixes = dir.join("ar.aff");
        let words = dir.join("ar.dic");
        for file in [&affixes, &words] {
            if !file.is_file() {
                return Err(format!("the dictionary file {} is missing", file.display()));
            }
        }
        let affixes = affixes.to_string_lossy().into_owned();
        let words = words.to_string_lossy().into_owned();
        let (sender, receiver) = mpsc::channel::<Job>();
        let receiver = Arc::new(Mutex::new(receiver));
        for index in 0..threads.max(1) {
            let (affixes, words, receiver) =
                (affixes.clone(), words.clone(), Arc::clone(&receiver));
            thread::Builder::new()
                .name(format!("dictionary-{index}"))
                .spawn(move || serve(&affixes, &words, &receiver))
                .map_err(|error| format!("starting a dictionary thread: {error}"))?;
        }
        let capacity = NonZeroUsize::new(cached_words).unwrap_or(NonZeroUsize::MIN);
        Ok(Self {
            jobs: Mutex::new(sender),
            cache: Mutex::new(LruCache::new(capacity)),
        })
    }

    fn ask(&self, word: &str) -> Option<String> {
        let (answer, answered) = mpsc::channel();
        let sent = self
            .jobs
            .lock()
            .ok()
            .map(|jobs| jobs.send((word.to_owned(), answer)).is_ok());
        if sent != Some(true) {
            return None;
        }
        answered.recv().ok().flatten()
    }
}

impl DictionaryStems for Dictionary {
    fn longest_stem(&self, word: &str) -> Option<String> {
        if word.contains('\0') {
            return None;
        }
        if let Some(found) = self
            .cache
            .lock()
            .ok()
            .and_then(|mut cache| cache.get(word).cloned())
        {
            return found;
        }
        let stem = self.ask(word);
        if let Ok(mut cache) = self.cache.lock() {
            cache.put(word.to_owned(), stem.clone());
        }
        stem
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one_thread() -> Dictionary {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("hunspell/ar");
        Dictionary::open(&dir, 1, 10).expect("the Ayaspell dictionary")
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
}
