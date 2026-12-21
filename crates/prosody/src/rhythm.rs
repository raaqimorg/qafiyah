use std::collections::HashMap;

use crate::arudi::{IrregularWords, sound_part};
use crate::text::{Marks, normalize_part};
use crate::words::WordTable;

const WINDOW: usize = 8;
const SYMBOL_COUNT: u32 = 5;
const GUESS: u32 = 2;
const START: u32 = 3;
const END: u32 = 4;
const SMOOTHING: f64 = 0.1;

#[derive(Debug, Clone, PartialEq)]
pub struct RhythmVote {
    pub meter: String,
    pub score: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RhythmScan {
    pub votes: Vec<RhythmVote>,
    pub window_count: usize,
}

impl RhythmScan {
    pub fn margin(&self) -> f64 {
        match (self.votes.first(), self.votes.get(1)) {
            (Some(top), Some(next)) => top.score - next.score,
            _ => 0.0,
        }
    }
}

#[derive(Debug, Clone)]
pub struct RhythmTable {
    meters: Vec<String>,
    counts: Vec<u32>,
    totals: Vec<u32>,
}

pub(crate) fn signature(part: &str, irregular: &IrregularWords, words: &WordTable) -> String {
    let mut normalized = normalize_part(part).words;
    for letter in normalized
        .iter_mut()
        .flat_map(|word| word.letters.iter_mut())
    {
        letter.marks = Marks::default();
    }
    words.fill(&mut normalized);
    let mut symbols = String::new();
    for letter in sound_part(&normalized, irregular) {
        if letter.is_guessed() {
            symbols.push('?');
        } else if let Some(choice) = letter.choices.iter().min_by_key(|choice| choice.cost) {
            symbols.push_str(&choice.bits);
        }
    }
    symbols
}

fn windows(signature: &str) -> Vec<usize> {
    let mut symbols = vec![START];
    symbols.extend(signature.chars().map(|symbol| match symbol {
        '0' => 0,
        '1' => 1,
        _ => GUESS,
    }));
    symbols.push(END);
    symbols
        .windows(WINDOW)
        .filter_map(|window| {
            let code = window.iter().fold(0_u32, |code, symbol| {
                code.saturating_mul(SYMBOL_COUNT).saturating_add(*symbol)
            });
            usize::try_from(code).ok()
        })
        .collect()
}

fn code_count() -> usize {
    (0..WINDOW).fold(1_usize, |count, _| count.saturating_mul(5))
}

impl RhythmTable {
    pub fn new(meters: &[&str]) -> Self {
        Self {
            meters: meters.iter().map(ToString::to_string).collect(),
            counts: vec![0; code_count().saturating_mul(meters.len())],
            totals: vec![0; meters.len()],
        }
    }

    fn meter_index(&self, meter: &str) -> Option<usize> {
        self.meters.iter().position(|known| known == meter)
    }

    fn slot(&self, code: usize, meter: usize) -> usize {
        code.saturating_mul(self.meters.len()).saturating_add(meter)
    }

    pub fn learn(&mut self, meter: &str, signature: &str) {
        let Some(meter) = self.meter_index(meter) else {
            return;
        };
        for code in windows(signature) {
            let slot = self.slot(code, meter);
            if let Some(count) = self.counts.get_mut(slot) {
                *count = count.saturating_add(1);
            }
            if let Some(total) = self.totals.get_mut(meter) {
                *total = total.saturating_add(1);
            }
        }
    }

    pub fn absorb(&mut self, other: &Self) {
        for (count, added) in self.counts.iter_mut().zip(&other.counts) {
            *count = count.saturating_add(*added);
        }
        for (total, added) in self.totals.iter_mut().zip(&other.totals) {
            *total = total.saturating_add(*added);
        }
    }

    pub fn vote(&self, signatures: &[String], held_out: Option<&str>) -> RhythmScan {
        let held_out = held_out.and_then(|meter| self.meter_index(meter));
        let mut own: HashMap<usize, u32> = HashMap::new();
        for code in signatures.iter().flat_map(|signature| windows(signature)) {
            let count = own.entry(code).or_default();
            *count = count.saturating_add(1);
        }
        let window_count = own
            .values()
            .fold(0_u32, |sum, count| sum.saturating_add(*count));
        let vocabulary = f64::from(u32::try_from(code_count()).unwrap_or(u32::MAX));
        let mut votes: Vec<RhythmVote> = self
            .meters
            .iter()
            .enumerate()
            .map(|(meter, slug)| {
                let held = held_out == Some(meter);
                let total = self.totals.get(meter).copied().unwrap_or_default();
                let total = if held {
                    total.saturating_sub(window_count)
                } else {
                    total
                };
                let denominator = (f64::from(total) + SMOOTHING * vocabulary).ln();
                let sum = own.iter().fold(0.0_f64, |sum, (code, repeats)| {
                    let seen = self
                        .counts
                        .get(self.slot(*code, meter))
                        .copied()
                        .unwrap_or_default();
                    let seen = if held {
                        seen.saturating_sub(*repeats)
                    } else {
                        seen
                    };
                    sum + f64::from(*repeats) * ((f64::from(seen) + SMOOTHING).ln() - denominator)
                });
                RhythmVote {
                    meter: slug.clone(),
                    score: if window_count == 0 {
                        0.0
                    } else {
                        sum / f64::from(window_count)
                    },
                }
            })
            .collect();
        votes.sort_by(|left, right| {
            right
                .score
                .total_cmp(&left.score)
                .then_with(|| left.meter.cmp(&right.meter))
        });
        RhythmScan {
            votes,
            window_count: usize::try_from(window_count).unwrap_or(usize::MAX),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TAWIL: &str = "1101011010101101011010";
    const KAMIL: &str = "111011011101101110110";

    fn table() -> RhythmTable {
        let mut table = RhythmTable::new(&["altawil", "alkamil"]);
        for _ in 0..5 {
            table.learn("altawil", TAWIL);
            table.learn("alkamil", KAMIL);
        }
        table
    }

    #[test]
    fn a_part_votes_for_the_meter_whose_poems_used_its_rhythm() {
        let scan = table().vote(&[TAWIL.to_string()], None);
        assert_eq!(scan.votes.first().unwrap().meter, "altawil");
        assert!(scan.margin() > 0.0);
    }

    #[test]
    fn a_held_out_poem_does_not_vote_with_its_own_parts() {
        let mut table = RhythmTable::new(&["altawil", "alkamil"]);
        table.learn("altawil", TAWIL);
        table.learn("alkamil", KAMIL);
        let scan = table.vote(&[TAWIL.to_string()], Some("altawil"));
        assert!(scan.margin().abs() < 0.2, "{scan:?}");
    }

    #[test]
    fn a_part_with_guessed_letters_votes_by_the_windows_it_shares() {
        let scan = table().vote(&["1101011010101101011?10".to_string()], None);
        assert_eq!(scan.votes.first().unwrap().meter, "altawil");
    }

    #[test]
    fn two_tables_learned_apart_add_up() {
        let mut first = RhythmTable::new(&["altawil", "alkamil"]);
        first.learn("altawil", TAWIL);
        let mut second = RhythmTable::new(&["altawil", "alkamil"]);
        second.learn("alkamil", KAMIL);
        first.absorb(&second);
        let scan = first.vote(&[KAMIL.to_string()], None);
        assert_eq!(scan.votes.first().unwrap().meter, "alkamil");
    }

    #[test]
    fn a_poem_without_parts_gives_no_margin() {
        let scan = table().vote(&[], None);
        assert_eq!(scan.window_count, 0);
        assert!(scan.margin().abs() < f64::EPSILON);
    }

    #[test]
    fn the_signature_of_a_part_ignores_its_written_marks() {
        let irregular = IrregularWords::load().unwrap();
        let words = WordTable::default();
        assert_eq!(
            signature("قِفَا نَبْكِ مِنْ ذِكْرَى", &irregular, &words),
            signature("قفا نبك من ذكرى", &irregular, &words)
        );
    }

    #[test]
    fn the_signature_marks_a_letter_that_may_move_or_be_still_as_a_guess() {
        let irregular = IrregularWords::load().unwrap();
        assert_eq!(signature("كتب", &irregular, &WordTable::default()), "1?10");
    }
}
