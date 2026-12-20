mod arudi;
mod meters;
mod poem;
mod scan;
mod text;

pub use arudi::IrregularWordsError;
pub use meters::{MetersError, Shape};
pub use poem::{PoemCandidate, PoemScan};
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
    irregular: arudi::IrregularWords,
}

impl Prosody {
    pub fn new() -> Result<Self, ProsodyError> {
        Ok(Self {
            meters: meters::Meters::load()?,
            irregular: arudi::IrregularWords::load()?,
        })
    }

    pub fn family_of<'a>(&'a self, meter_slug: &'a str) -> Option<&'a str> {
        self.meters.family_of(meter_slug)
    }

    pub fn cheapest_scansion(&self, part: &str) -> String {
        scan::cheapest_scansion(part, &self.irregular)
    }

    pub fn scan_poem(&self, verses: &[&[&str]]) -> PoemScan {
        poem::scan_poem(&self.meters, &self.irregular, verses)
    }

    pub fn scan_verse(&self, verse: &VerseText<'_>) -> VerseScan {
        scan::scan_verse(&self.meters, &self.irregular, verse)
    }
}
