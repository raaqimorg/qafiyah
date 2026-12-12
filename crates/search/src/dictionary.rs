use std::num::NonZeroUsize;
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
        let units = |stem: &String| stem.encode_utf16().count();
        units(a)
            .cmp(&units(b))
            .then_with(|| a.encode_utf16().cmp(b.encode_utf16()))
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
        if answer.send(longest(hunspell.stem(&word))).is_err() {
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
