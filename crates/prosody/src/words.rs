use std::collections::HashMap;

use crate::arudi::{IrregularWords, PREFIXES, sound_words};
use crate::text::{Marks, Word};

const MIN_SPELLINGS: u32 = 3;
const AGREEMENT_PERCENT: u32 = 60;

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

    pub(crate) fn absorb(&mut self, other: Self) {
        for (word, spellings) in other.spellings {
            let known = self.spellings.entry(word).or_default();
            for (marks, count) in spellings {
                let total = known.entry(marks).or_default();
                *total = total.saturating_add(count);
            }
        }
    }

    fn agreeing(&self, word: &Word, key: &str) -> (Vec<(&Vec<Marks>, u32)>, u32) {
        let spellings: Vec<(&Vec<Marks>, u32)> = self
            .spellings
            .get(key)
            .map(|known| {
                known
                    .iter()
                    .filter(|(spelling, _)| agrees(word, spelling))
                    .map(|(spelling, count)| (spelling, *count))
                    .collect()
            })
            .unwrap_or_default();
        let total = spellings
            .iter()
            .fold(0_u32, |sum, (_, count)| sum.saturating_add(*count));
        (spellings, total)
    }

    fn hamza_spelling(&self, word: &Word) -> Option<(usize, char)> {
        let letters = &word.letters;
        let index = match letters.as_slice() {
            [first, ..] if first.base == 'ا' => 0,
            [prefix, second, ..] if PREFIXES.contains(&prefix.base) && second.base == 'ا' => 1,
            _ => return None,
        };
        if has_mark(letters.get(index)?.marks) {
            return None;
        }
        let key = |base: char| -> String {
            letters
                .iter()
                .enumerate()
                .map(|(at, letter)| if at == index { base } else { letter.base })
                .collect()
        };
        let (_, bare_total) = self.agreeing(word, &bare(word));
        let counts: Vec<(char, u32)> = ['أ', 'إ', 'آ']
            .into_iter()
            .map(|base| (base, self.agreeing(word, &key(base)).1))
            .collect();
        let all = counts
            .iter()
            .fold(bare_total, |sum, (_, count)| sum.saturating_add(*count));
        let (base, count) = counts.into_iter().max_by_key(|(_, count)| *count)?;
        (count >= MIN_SPELLINGS
            && count.saturating_mul(100) >= all.saturating_mul(AGREEMENT_PERCENT))
        .then_some((index, base))
    }

    pub(crate) fn fill(&self, words: &mut [Word]) {
        for word in words {
            if word.letters.iter().all(|letter| has_mark(letter.marks)) {
                continue;
            }
            if let Some((index, base)) = self.hamza_spelling(word)
                && let Some(letter) = word.letters.get_mut(index)
            {
                letter.base = base;
            }
            let (spellings, total) = self.agreeing(word, &bare(word));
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
                    letter.filled = true;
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
    fn two_tables_learned_apart_add_up_to_the_table_learned_together() {
        let mut first = table(&[("مِنْهُ", 2)]);
        first.absorb(table(&[("مِنْهُ", 1)]));
        let marks = filled(&first, "منه");
        assert_eq!(marks.first().unwrap().vowel, Some(Vowel::Kasra));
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

    fn filled_bases(table: &WordTable, text: &str) -> String {
        let mut words = normalize_part(text).words;
        table.fill(&mut words);
        bare(words.first().unwrap())
    }

    #[test]
    fn a_bare_alif_the_corpus_writes_with_a_hamza_takes_the_hamza() {
        let table = table(&[("أَنْفاسِهِ", 3)]);
        assert_eq!(filled_bases(&table, "انفاسه"), "أنفاسه");
        assert_eq!(
            filled(&table, "انفاسه").first().unwrap().vowel,
            Some(Vowel::Fatha)
        );
    }

    #[test]
    fn a_bare_alif_after_a_prefix_the_corpus_writes_with_a_hamza_takes_the_hamza() {
        assert_eq!(filled_bases(&table(&[("وَإِنْ", 3)]), "وان"), "وإن");
    }

    #[test]
    fn a_bare_alif_the_corpus_mostly_writes_bare_stays_bare() {
        let table = table(&[("انْتَمَى", 4), ("أَنْتَمِي", 1)]);
        assert_eq!(filled_bases(&table, "انتمى"), "انتمى");
    }

    #[test]
    fn a_word_seen_fewer_than_three_times_stays_bare() {
        let marks = filled(&table(&[("مِنْ", 2)]), "من");
        assert_eq!(marks, vec![Marks::default(), Marks::default()]);
    }

    #[test]
    fn a_letter_the_corpus_disagrees_on_stays_bare() {
        let marks = filled(&table(&[("عِلْمٌ", 3), ("عَلِمَ", 3)]), "علم");
        assert!(marks.first().unwrap().vowel.is_some());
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
