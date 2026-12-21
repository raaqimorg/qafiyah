use std::ops::Range;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) enum Vowel {
    Fatha,
    Damma,
    Kasra,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub(crate) struct Marks {
    pub(crate) vowel: Option<Vowel>,
    pub(crate) tanween: bool,
    pub(crate) shadda: bool,
    pub(crate) sukun: bool,
    pub(crate) dagger_alif: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Letter {
    pub(crate) base: char,
    pub(crate) marks: Marks,
    pub(crate) source: Range<usize>,
    pub(crate) filled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Word {
    pub(crate) letters: Vec<Letter>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SuspectKind {
    RepeatedMark,
    ConflictingVowels,
    MarkAfterSpace,
    ShaddaOnFirstLetter,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct SuspectMark {
    pub kind: SuspectKind,
    pub part: usize,
    pub source: Range<usize>,
}

#[derive(Debug, Default)]
pub(crate) struct NormalizedPart {
    pub(crate) words: Vec<Word>,
    pub(crate) suspect_marks: Vec<SuspectMark>,
}

const TATWEEL: char = '\u{640}';
const QURANIC_SUKUN: char = '\u{6e1}';

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mark {
    Vowel(Vowel),
    Tanween(Vowel),
    Shadda,
    Sukun,
    DaggerAlif,
    Madda,
    HamzaAbove,
    HamzaBelow,
}

fn mark_of(character: char) -> Option<Mark> {
    match character {
        '\u{64b}' => Some(Mark::Tanween(Vowel::Fatha)),
        '\u{64c}' => Some(Mark::Tanween(Vowel::Damma)),
        '\u{64d}' => Some(Mark::Tanween(Vowel::Kasra)),
        '\u{64e}' => Some(Mark::Vowel(Vowel::Fatha)),
        '\u{64f}' => Some(Mark::Vowel(Vowel::Damma)),
        '\u{650}' => Some(Mark::Vowel(Vowel::Kasra)),
        '\u{651}' => Some(Mark::Shadda),
        '\u{652}' | QURANIC_SUKUN => Some(Mark::Sukun),
        '\u{653}' => Some(Mark::Madda),
        '\u{654}' => Some(Mark::HamzaAbove),
        '\u{655}' => Some(Mark::HamzaBelow),
        '\u{670}' => Some(Mark::DaggerAlif),
        _ => None,
    }
}

fn is_arabic_letter(character: char) -> bool {
    matches!(character, '\u{621}'..='\u{63a}' | '\u{641}'..='\u{64a}')
}

fn is_dropped(character: char) -> bool {
    character == TATWEEL
        || (matches!(character, '\u{6d6}'..='\u{6ed}') && character != QURANIC_SUKUN)
}

fn is_presentation_form(character: char) -> bool {
    matches!(character, '\u{fb50}'..='\u{fdff}' | '\u{fe70}'..='\u{feff}')
}

fn fold(character: char) -> Vec<char> {
    match character {
        '\u{6cc}' | '\u{6d0}' => vec!['ي'],
        '\u{6a9}' => vec!['ك'],
        '\u{671}' => vec!['ا'],
        _ if is_presentation_form(character) => {
            use unicode_normalization::UnicodeNormalization;
            character.to_string().nfkc().collect()
        }
        _ => vec![character],
    }
}

#[derive(Default)]
struct Builder {
    words: Vec<Word>,
    current: Vec<Letter>,
    conflicted: bool,
    suspect_marks: Vec<SuspectMark>,
}

impl Builder {
    fn end_word(&mut self) {
        if !self.current.is_empty() {
            self.words.push(Word {
                letters: std::mem::take(&mut self.current),
            });
        }
    }

    fn push_letter(&mut self, base: char, source: Range<usize>) {
        self.conflicted = false;
        self.current.push(Letter {
            base,
            marks: Marks::default(),
            source,
            filled: false,
        });
    }

    fn push_mark(&mut self, mark: Mark, source: Range<usize>) {
        let after_space = self.current.is_empty();
        let letter = if after_space {
            self.words
                .last_mut()
                .and_then(|word| word.letters.last_mut())
        } else {
            self.current.last_mut()
        };
        let Some(letter) = letter else {
            return;
        };
        if after_space {
            self.suspect_marks.push(SuspectMark {
                kind: SuspectKind::MarkAfterSpace,
                part: 0,
                source: source.clone(),
            });
        } else if letter.source.end == source.start {
            letter.source.end = source.end;
        }
        if let Some(kind) = apply_mark(letter, mark, &mut self.conflicted) {
            self.suspect_marks.push(SuspectMark {
                kind,
                part: 0,
                source,
            });
        }
    }
}

fn apply_mark(letter: &mut Letter, mark: Mark, conflicted: &mut bool) -> Option<SuspectKind> {
    let marks = &mut letter.marks;
    match mark {
        Mark::Vowel(vowel) | Mark::Tanween(vowel) => {
            let tanween = matches!(mark, Mark::Tanween(_));
            if *conflicted {
                return None;
            }
            match marks.vowel {
                Some(existing) if existing == vowel && marks.tanween == tanween => {
                    Some(SuspectKind::RepeatedMark)
                }
                Some(_) => {
                    marks.vowel = None;
                    marks.tanween = false;
                    *conflicted = true;
                    Some(SuspectKind::ConflictingVowels)
                }
                None => {
                    marks.vowel = Some(vowel);
                    marks.tanween = tanween;
                    marks.sukun = false;
                    None
                }
            }
        }
        Mark::Shadda => {
            if marks.shadda {
                return Some(SuspectKind::RepeatedMark);
            }
            marks.shadda = true;
            None
        }
        Mark::Sukun => {
            if marks.sukun {
                return Some(SuspectKind::RepeatedMark);
            }
            marks.sukun = true;
            marks.vowel = None;
            marks.tanween = false;
            None
        }
        Mark::DaggerAlif => {
            marks.dagger_alif = true;
            None
        }
        Mark::Madda => {
            if letter.base == 'ا' {
                letter.base = 'آ';
            }
            None
        }
        Mark::HamzaAbove => {
            letter.base = match letter.base {
                'ا' => 'أ',
                'و' => 'ؤ',
                'ي' | 'ى' => 'ئ',
                other => other,
            };
            None
        }
        Mark::HamzaBelow => {
            if letter.base == 'ا' {
                letter.base = 'إ';
            }
            None
        }
    }
}

fn clear_long_vowel_sukun(word: &mut Word) {
    let mut previous_vowel = None;
    for letter in &mut word.letters {
        let long = matches!(
            (letter.base, previous_vowel),
            ('ي', Some(Vowel::Kasra)) | ('و', Some(Vowel::Damma))
        );
        if long && letter.marks.sukun && !letter.marks.shadda {
            letter.marks.sukun = false;
        }
        previous_vowel = letter.marks.vowel;
    }
}

fn move_alif_marks(word: &mut Word) {
    let mut index: usize = 1;
    while let (Some(previous), Some(alif)) = (
        word.letters.get(index.saturating_sub(1)).cloned(),
        word.letters.get(index).cloned(),
    ) {
        let carries_fatha = alif.base == 'ا' || (alif.base == 'ى' && alif.marks.tanween);
        if carries_fatha && alif.marks.vowel == Some(Vowel::Fatha) {
            let previous_open = previous.marks.vowel.is_none() && !previous.marks.sukun;
            if alif.marks.tanween || previous_open {
                if let Some(target) = word.letters.get_mut(index.saturating_sub(1)) {
                    target.marks.vowel = Some(Vowel::Fatha);
                    target.marks.tanween = alif.marks.tanween;
                    target.marks.sukun = false;
                }
                if let Some(source) = word.letters.get_mut(index) {
                    source.marks.vowel = None;
                    source.marks.tanween = false;
                }
            }
        }
        index = index.saturating_add(1);
    }
}

pub(crate) fn normalize_part(part: &str) -> NormalizedPart {
    let mut builder = Builder::default();
    for (offset, original) in part.char_indices() {
        let source = offset..offset.saturating_add(original.len_utf8());
        for character in fold(original) {
            if is_dropped(character) {
                continue;
            }
            if let Some(mark) = mark_of(character) {
                builder.push_mark(mark, source.clone());
            } else if is_arabic_letter(character) {
                builder.push_letter(character, source.clone());
            } else {
                builder.end_word();
            }
        }
    }
    builder.end_word();
    let mut words = builder.words;
    let mut suspect_marks = builder.suspect_marks;
    if let Some(first) = words
        .first_mut()
        .and_then(|word| word.letters.first_mut())
        .filter(|letter| letter.marks.shadda)
    {
        first.marks.shadda = false;
        suspect_marks.push(SuspectMark {
            kind: SuspectKind::ShaddaOnFirstLetter,
            part: 0,
            source: first.source.clone(),
        });
    }
    for first in words
        .iter_mut()
        .skip(1)
        .filter_map(|word| word.letters.first_mut())
    {
        first.marks.shadda = false;
    }
    for word in &mut words {
        clear_long_vowel_sukun(word);
        move_alif_marks(word);
    }
    NormalizedPart {
        words,
        suspect_marks,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn letters(part: &str) -> Vec<(char, Marks)> {
        normalize_part(part)
            .words
            .iter()
            .flat_map(|word| {
                word.letters
                    .iter()
                    .map(|letter| (letter.base, letter.marks))
            })
            .collect()
    }

    fn word_bases(part: &str) -> Vec<String> {
        normalize_part(part)
            .words
            .iter()
            .map(|word| word.letters.iter().map(|letter| letter.base).collect())
            .collect()
    }

    #[test]
    fn tanween_before_shadda_reads_the_same_as_shadda_before_tanween() {
        let nfc_order = letters("عَدِي\u{64d}\u{651}");
        let other_order = letters("عَدِي\u{651}\u{64d}");
        assert_eq!(nfc_order, other_order);
        let last = nfc_order.last().unwrap().1;
        assert!(last.shadda);
        assert!(last.tanween);
        assert_eq!(last.vowel, Some(Vowel::Kasra));
    }

    #[test]
    fn a_presentation_form_lam_alif_folds_to_two_letters() {
        assert_eq!(word_bases("\u{fefb}"), vec!["لا".to_string()]);
    }

    #[test]
    fn tatweel_is_dropped() {
        assert_eq!(word_bases("قـــال"), vec!["قال".to_string()]);
    }

    #[test]
    fn persian_letters_and_alif_wasla_map_to_arabic_letters() {
        assert_eq!(word_bases("ٱلکرسی"), vec!["الكرسي".to_string()]);
    }

    #[test]
    fn a_decomposed_hamza_composes_onto_its_alif() {
        assert_eq!(word_bases("ا\u{654}مل"), vec!["أمل".to_string()]);
    }

    #[test]
    fn three_fathas_on_one_letter_read_as_one_and_are_reported() {
        let part = normalize_part("أَََمِنْ");
        let first = part.words.first().unwrap().letters.first().unwrap();
        assert_eq!(first.marks.vowel, Some(Vowel::Fatha));
        assert_eq!(
            part.suspect_marks.first().unwrap().kind,
            SuspectKind::RepeatedMark
        );
    }

    #[test]
    fn two_different_vowels_on_one_letter_leave_it_unmarked() {
        let part = normalize_part("بحُِوْمَانَةِ");
        let ha = part.words.first().unwrap().letters.get(1).unwrap();
        assert_eq!(ha.marks.vowel, None);
        assert_eq!(
            part.suspect_marks.first().unwrap().kind,
            SuspectKind::ConflictingVowels
        );
    }

    #[test]
    fn a_mark_after_a_space_joins_the_letter_before_it() {
        let part = normalize_part("لمَ ْتَكَلَّمِ");
        let mim = part.words.first().unwrap().letters.get(1).unwrap();
        assert!(mim.marks.sukun);
        assert_eq!(part.words.len(), 2);
        assert_eq!(
            part.suspect_marks.first().unwrap().kind,
            SuspectKind::MarkAfterSpace
        );
    }

    #[test]
    fn a_shadda_on_the_first_letter_of_a_part_is_dropped_and_reported() {
        let part = normalize_part("وّذي");
        let waw = part.words.first().unwrap().letters.first().unwrap();
        assert!(!waw.marks.shadda);
        assert_eq!(
            part.suspect_marks.first().unwrap().kind,
            SuspectKind::ShaddaOnFirstLetter
        );
    }

    #[test]
    fn a_shadda_of_idgham_on_the_first_letter_of_a_later_word_is_dropped() {
        let part = normalize_part("دِمنةٌ لَّم");
        let lam = part.words.get(1).unwrap().letters.first().unwrap();
        assert!(!lam.marks.shadda);
        assert_eq!(lam.marks.vowel, Some(Vowel::Fatha));
        assert!(part.suspect_marks.is_empty());
    }

    #[test]
    fn a_fatha_on_the_alif_of_lam_alif_moves_to_the_lam() {
        let marks = letters("الخِلاَجِ");
        let lam = marks.get(3).unwrap();
        let alif = marks.get(4).unwrap();
        assert_eq!(lam.0, 'ل');
        assert_eq!(lam.1.vowel, Some(Vowel::Fatha));
        assert_eq!(alif.1.vowel, None);
    }

    #[test]
    fn fathatan_on_a_final_alif_moves_to_the_letter_before_it() {
        let marks = letters("كِتَابًا");
        let ba = marks.get(3).unwrap();
        assert_eq!(ba.0, 'ب');
        assert!(ba.1.tanween);
        assert!(!marks.last().unwrap().1.tanween);
    }

    #[test]
    fn fathatan_on_a_final_alif_maqsura_moves_to_the_letter_before_it() {
        let marks = letters("قِلىً");
        let lam = marks.get(1).unwrap();
        assert_eq!(lam.0, 'ل');
        assert!(lam.1.tanween);
        assert!(!marks.last().unwrap().1.tanween);
    }

    #[test]
    fn punctuation_and_digits_end_a_word() {
        assert_eq!(word_bases("قال،ثم 3 مضى"), vec!["قال", "ثم", "مضى"]);
    }

    #[test]
    fn each_letter_points_at_its_bytes_in_the_original_part() {
        let part = "قـالَ";
        let normalized = normalize_part(part);
        let lam = normalized.words.first().unwrap().letters.get(2).unwrap();
        assert_eq!(part.get(lam.source.clone()), Some("لَ"));
    }
}
