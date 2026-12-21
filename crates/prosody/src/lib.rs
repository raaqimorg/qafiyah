use std::collections::BTreeMap;

mod arudi;
mod band;
mod free;
mod meters;
mod poem;
mod rhythm;
mod scan;
mod text;
mod words;

pub use arudi::IrregularWordsError;
pub use band::{
    Band, Decision, POET_RULE, PoetOpinion, RhythmOpinion, RulesOpinion, Source, band, decide,
};
pub use free::{FreeVerseCandidate, FreeVerseScan, era_has_free_verse};
pub use meters::{MetersError, Shape};
pub use poem::{PoemCandidate, PoemScan};
pub use rhythm::{RhythmScan, RhythmTable, RhythmVote};
pub use scan::{
    AbstainReason, Evidence, MatchKind, MeterCandidate, PartScan, ScannedFoot, Verdict, VerseScan,
    VerseText,
};
pub use text::{SuspectKind, SuspectMark};

#[derive(Debug, thiserror::Error)]
pub enum ProsodyError {
    #[error(transparent)]
    Meters(#[from] MetersError),
    #[error(transparent)]
    IrregularWords(#[from] IrregularWordsError),
}

pub struct Prosody {
    meters: meters::Meters,
    nabati: meters::Meters,
    irregular: arudi::IrregularWords,
    words: words::WordTable,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct MuwashshahScan {
    pub parts: Vec<VerseScan>,
    pub meters: Vec<(String, usize)>,
}

fn single_part_verses<'a>(verses: &[&'a [&'a str]]) -> Vec<&'a [&'a str]> {
    verses.iter().flat_map(|parts| parts.chunks(1)).collect()
}

impl Prosody {
    pub fn new() -> Result<Self, ProsodyError> {
        Ok(Self {
            meters: meters::Meters::load()?,
            nabati: meters::Meters::load_nabati()?,
            irregular: arudi::IrregularWords::load()?,
            words: words::WordTable::default(),
        })
    }

    pub fn family_of<'a>(&'a self, meter_slug: &'a str) -> Option<&'a str> {
        self.meters.family_of(meter_slug)
    }

    pub fn produces(&self, meter_slug: &str) -> bool {
        self.meters.produces(meter_slug)
    }

    pub fn cheapest_scansion(&self, part: &str) -> String {
        scan::cheapest_scansion(part, &self.irregular, &self.words)
    }

    pub fn scan_poem(&self, verses: &[&[&str]]) -> PoemScan {
        poem::scan_poem(
            &self.meters,
            &self.irregular,
            &self.words,
            verses,
            scan::Reading::Classical,
        )
    }

    pub fn scan_nabati_poem(&self, verses: &[&[&str]]) -> PoemScan {
        poem::scan_poem(
            &self.nabati,
            &self.irregular,
            &self.words,
            &single_part_verses(verses),
            scan::Reading::Dialect,
        )
    }

    pub fn scan_muwashshah(&self, verses: &[&[&str]]) -> MuwashshahScan {
        let parts: Vec<VerseScan> = single_part_verses(verses)
            .into_iter()
            .map(|parts| {
                self.scan_verse(&VerseText {
                    parts,
                    is_opening: false,
                })
            })
            .collect();
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();
        for part in &parts {
            if part.verdict == Verdict::Detected
                && let Some(top) = part.candidates.first()
            {
                let count = counts.entry(top.meter.clone()).or_default();
                *count = count.saturating_add(1);
            }
        }
        let mut meters: Vec<(String, usize)> = counts.into_iter().collect();
        meters.sort_by(|left, right| right.1.cmp(&left.1).then_with(|| left.0.cmp(&right.0)));
        MuwashshahScan { parts, meters }
    }

    pub fn scan_verse(&self, verse: &VerseText<'_>) -> VerseScan {
        scan::scan_verse(&self.meters, &self.irregular, &self.words, verse)
    }

    pub fn scan_nabati_verse(&self, verse: &VerseText<'_>) -> VerseScan {
        scan::scan_verse_as(
            &self.nabati,
            &self.irregular,
            &self.words,
            verse,
            scan::Reading::Dialect,
        )
    }

    pub fn scan_free_verse(&self, lines: &[&str]) -> FreeVerseScan {
        free::scan_free_verse(&self.meters, &self.irregular, &self.words, lines)
    }

    pub fn rhythm_signature(&self, part: &str) -> String {
        rhythm::signature(part, &self.irregular, &self.words)
    }

    pub fn meter_slugs(&self) -> Vec<&str> {
        self.meters.meter_slugs()
    }

    pub fn free_verse_slugs(&self) -> Vec<&str> {
        self.meters.free_verse_slugs()
    }

    pub fn absorb_words(&mut self, other: Self) {
        self.words.absorb(other.words);
    }

    pub fn learn_part(&mut self, part: &str) {
        let normalized = text::normalize_part(part);
        self.words.learn(&normalized.words, &self.irregular);
    }
}
