use std::collections::HashMap;

use crate::arudi::{IrregularWords, sound_words};
use crate::text::{Marks, Word};

const MIN_SPELLINGS: u32 = 3;
const AGREEMENT_PERCENT: u32 = 80;

#[derive(Debug, Default)]
pub(crate) struct WordTable {
    spellings: HashMap<String, HashMap<Vec<Marks>, u32>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct Sound {
    moving: bool,
    still: bool,
    doubled: bool,
    nunated: bool,
}

impl Sound {
    fn of(marks: Marks) -> Self {
        Self {
            moving: marks.vowel.is_some() || marks.dagger_alif,
            still: marks.sukun,
            doubled: marks.shadda,
            nunated: marks.tanween,
        }
    }
}

fn bare(word: &Word) -> String {
    word.letters.iter().map(|letter| letter.base).collect()
}

fn has_mark(marks: Marks) -> bool {
    marks.vowel.is_some() || marks.sukun || marks.shadda || marks.tanween || marks.dagger_alif
}

fn is_fully_marked(word: &Word, irregular: &IrregularWords) -> bool {
    sound_words(std::slice::from_ref(word), irregular, false)
        .iter()
        .all(|letter| {
            !["0", "1"].iter().all(|bits| {
                letter
                    .choices
                    .iter()
                    .any(|choice| !choice.repaired && choice.bits == *bits)
            })
        })
}

fn agrees(word: &Word, spelling: &[Marks]) -> bool {
    word.letters.iter().zip(spelling).all(|(letter, known)| {
        let text = letter.marks;
        (text.vowel.is_none() || text.vowel == known.vowel)
            && (!text.sukun || known.sukun)
            && (!text.shadda || known.shadda)
            && (!text.tanween || known.tanween)
    })
}

fn agreed_marks(spellings: &[(&Vec<Marks>, u32)], index: usize, total: u32) -> Option<Marks> {
    let mut by_sound: HashMap<Sound, (u32, HashMap<Marks, u32>)> = HashMap::new();
    for (spelling, count) in spellings {
        let Some(marks) = spelling.get(index) else {
            continue;
        };
        let (sound_count, by_marks) = by_sound.entry(Sound::of(*marks)).or_default();
        *sound_count = sound_count.saturating_add(*count);
        let marks_count = by_marks.entry(*marks).or_default();
        *marks_count = marks_count.saturating_add(*count);
    }
    let (count, by_marks) = by_sound.into_values().max_by_key(|(count, _)| *count)?;
    if count.saturating_mul(100) < total.saturating_mul(AGREEMENT_PERCENT) {
        return None;
    }
    by_marks
        .into_iter()
        .max_by_key(|(_, count)| *count)
        .map(|(marks, _)| marks)
}

impl WordTable {
    pub(crate) fn learn(&mut self, words: &[Word], irregular: &IrregularWords) {
        for word in words {
            if !is_fully_marked(word, irregular) {
                continue;
            }
            let marks: Vec<Marks> = word.letters.iter().map(|letter| letter.marks).collect();
            let count = self
                .spellings
                .entry(bare(word))
                .or_default()
                .entry(marks)
                .or_default();
            *count = count.saturating_add(1);
        }
    }

    pub(crate) fn fill(&self, words: &mut [Word]) {
        for word in words {
            if word.letters.iter().all(|letter| has_mark(letter.marks)) {
                continue;
            }
            let Some(known) = self.spellings.get(&bare(word)) else {
                continue;
            };
            let spellings: Vec<(&Vec<Marks>, u32)> = known
                .iter()
                .filter(|(spelling, _)| agrees(word, spelling))
                .map(|(spelling, count)| (spelling, *count))
                .collect();
            let total = spellings
                .iter()
                .fold(0_u32, |sum, (_, count)| sum.saturating_add(*count));
            if total < MIN_SPELLINGS {
                continue;
            }
            let last = word.letters.len().saturating_sub(1);
            for (index, letter) in word.letters.iter_mut().enumerate() {
                if has_mark(letter.marks) || index == last {
                    continue;
                }
                if let Some(marks) = agreed_marks(&spellings, index, total) {
                    letter.marks = marks;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::text::{Vowel, normalize_part};

    fn table(spellings: &[(&str, usize)]) -> WordTable {
        let irregular = IrregularWords::load().unwrap();
        let mut table = WordTable::default();
        for (spelling, count) in spellings {
            for _ in 0..*count {
                table.learn(&normalize_part(spelling).words, &irregular);
            }
        }
        table
    }

    fn filled(table: &WordTable, text: &str) -> Vec<Marks> {
        let mut words = normalize_part(text).words;
        table.fill(&mut words);
        words
            .first()
            .unwrap()
            .letters
            .iter()
            .map(|letter| letter.marks)
            .collect()
    }

    #[test]
    fn a_bare_word_takes_the_marks_the_corpus_agrees_on() {
        let marks = filled(&table(&[("مِنْهُ", 3)]), "منه");
        assert_eq!(marks.first().unwrap().vowel, Some(Vowel::Kasra));
        assert!(marks.get(1).unwrap().sukun);
    }

    #[test]
    fn the_last_letter_of_a_word_stays_bare_because_its_case_ending_depends_on_the_sentence() {
        let marks = filled(&table(&[("أَبْصَرَ", 5)]), "أبصر");
        assert_eq!(*marks.last().unwrap(), Marks::default());
    }

    #[test]
    fn a_word_seen_fewer_than_three_times_stays_bare() {
        let marks = filled(&table(&[("مِنْ", 2)]), "من");
        assert_eq!(marks, vec![Marks::default(), Marks::default()]);
    }

    #[test]
    fn a_letter_the_corpus_disagrees_on_stays_bare() {
        let marks = filled(&table(&[("عِلْمٌ", 3), ("عَلَمٌ", 2)]), "علم");
        assert_eq!(marks.first().unwrap().vowel, Some(Vowel::Kasra));
        assert_eq!(*marks.get(1).unwrap(), Marks::default());
    }

    #[test]
    fn a_mark_in_the_text_rules_out_the_spellings_that_disagree() {
        let marks = filled(&table(&[("عِلْمٌ", 3), ("عَلَمٌ", 3)]), "عَلم");
        assert_eq!(marks.get(1).unwrap().vowel, Some(Vowel::Fatha));
    }

    #[test]
    fn a_word_with_a_guessed_letter_is_not_learned() {
        let marks = filled(&table(&[("مِن", 5)]), "من");
        assert_eq!(marks, vec![Marks::default(), Marks::default()]);
    }
}
