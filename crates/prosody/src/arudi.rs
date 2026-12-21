use std::collections::HashMap;
use std::ops::Range;

use crate::text::{Letter, Vowel, Word, normalize_part};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Spelled {
    Silent,
    Plain,
    LongVowel,
    Doubled,
    Nunated,
    DoubledNunated,
    Lengthened,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Choice {
    pub(crate) bits: String,
    pub(crate) cost: u16,
    pub(crate) spelled: Spelled,
    pub(crate) repaired: bool,
}

pub(crate) const REPAIR_COST: u16 = 3;
pub(crate) const DOUBLING_COST: u16 = 2;
pub(crate) const PREFIXED_WASL_COST: u16 = 1;
pub(crate) const MOVING_GLIDE_COST: u16 = 2;

impl Choice {
    fn new(bits: &str, cost: u16, spelled: Spelled) -> Self {
        Self {
            bits: bits.to_string(),
            cost,
            spelled,
            repaired: false,
        }
    }

    fn repair(bits: &str, spelled: Spelled) -> Self {
        Self {
            repaired: true,
            ..Self::new(bits, REPAIR_COST, spelled)
        }
    }

    fn silent() -> Self {
        Self::new("", 0, Spelled::Silent)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Sounded {
    pub(crate) letter: char,
    pub(crate) vowel: Option<Vowel>,
    pub(crate) source: Range<usize>,
    pub(crate) choices: Vec<Choice>,
}

impl Sounded {
    pub(crate) fn is_guessed(&self) -> bool {
        ["0", "1"].iter().all(|bits| {
            self.choices
                .iter()
                .any(|choice| !choice.repaired && choice.cost == 0 && choice.bits == *bits)
        })
    }
}

#[derive(Debug, thiserror::Error)]
pub enum IrregularWordsError {
    #[error("words.json does not parse: {0}")]
    Parse(#[from] serde_json::Error),
    #[error("words.json spelling {0} is not one word")]
    NotOneWord(String),
    #[error("words.json gives {spelling} the other spelling {also}, which has a different length")]
    OtherSpellingLength { spelling: String, also: String },
}

#[derive(serde::Deserialize)]
struct IrregularEntry {
    spelling: String,
    #[serde(default)]
    silent: Vec<usize>,
    #[serde(default)]
    optional_silent: Vec<usize>,
    #[serde(default)]
    optional_doubled: Vec<usize>,
    #[serde(default)]
    also: Vec<String>,
}

#[derive(Debug, Clone)]
struct Irregular {
    letters: Vec<Letter>,
    silent: Vec<usize>,
    optional_silent: Vec<usize>,
    optional_doubled: Vec<usize>,
}

#[derive(Debug, Default)]
pub(crate) struct IrregularWords {
    by_letters: HashMap<String, Irregular>,
}

impl IrregularWords {
    pub(crate) fn load() -> Result<Self, IrregularWordsError> {
        let entries: Vec<IrregularEntry> = serde_json::from_str(include_str!("../words.json"))?;
        let mut by_letters = HashMap::new();
        for entry in entries {
            let mut words = normalize_part(&entry.spelling).words;
            let (Some(word), true) = (words.pop(), words.is_empty()) else {
                return Err(IrregularWordsError::NotOneWord(entry.spelling));
            };
            let irregular = Irregular {
                letters: word.letters,
                silent: entry.silent,
                optional_silent: entry.optional_silent,
                optional_doubled: entry.optional_doubled,
            };
            for also in &entry.also {
                if also.chars().count() != irregular.letters.len() {
                    return Err(IrregularWordsError::OtherSpellingLength {
                        spelling: entry.spelling,
                        also: also.clone(),
                    });
                }
                by_letters.insert(also.clone(), irregular.clone());
            }
            by_letters.insert(bases(&irregular.letters), irregular);
        }
        Ok(Self { by_letters })
    }
}

fn bases(letters: &[Letter]) -> String {
    letters.iter().map(|letter| letter.base).collect()
}

pub(crate) const PREFIXES: [char; 5] = ['و', 'ف', 'ب', 'ك', 'ل'];
const SUN_LETTERS: [char; 14] = [
    'ت', 'ث', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ل', 'ن',
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Role {
    Normal,
    Silent,
    OptionalSilent,
    OptionalDoubled,
    Wasl,
    OptionalWasl,
    ArticleLamSun,
    ArticleLamMoon,
}

#[derive(Debug, Clone)]
struct Slot {
    letter: Letter,
    role: Role,
}

fn is_bare(letter: &Letter) -> bool {
    letter.marks.vowel.is_none() && !letter.marks.sukun && !letter.marks.shadda
}

fn apply_irregular(slots: &mut [Slot], irregular: &IrregularWords) -> bool {
    let letters: Vec<Letter> = slots.iter().map(|slot| slot.letter.clone()).collect();
    for prefix_length in 0..=2 {
        let (Some(prefix), Some(rest)) =
            (letters.get(..prefix_length), letters.get(prefix_length..))
        else {
            return false;
        };
        if !prefix.iter().all(|letter| PREFIXES.contains(&letter.base)) {
            return false;
        }
        let joins_a_long_alif = prefix
            .last()
            .is_some_and(|letter| matches!(letter.base, 'ب' | 'ك' | 'ل'))
            && rest.first().is_some_and(|letter| letter.base == 'ا')
            && rest.get(1).is_none_or(|letter| letter.base != 'ل');
        if joins_a_long_alif {
            continue;
        }
        let Some(entry) = irregular.by_letters.get(&bases(rest)) else {
            continue;
        };
        for (index, (slot, canonical)) in slots
            .iter_mut()
            .skip(prefix_length)
            .zip(&entry.letters)
            .enumerate()
        {
            slot.letter.base = canonical.base;
            let marks = &mut slot.letter.marks;
            if marks.vowel.is_none() && !marks.sukun {
                marks.vowel = canonical.marks.vowel;
                marks.tanween = canonical.marks.tanween;
                marks.sukun = canonical.marks.sukun;
            }
            marks.shadda |= canonical.marks.shadda;
            marks.dagger_alif |= canonical.marks.dagger_alif;
            if entry.silent.contains(&index) {
                slot.role = Role::Silent;
            } else if entry.optional_silent.contains(&index) {
                slot.role = Role::OptionalSilent;
            } else if entry.optional_doubled.contains(&index) && is_bare(&slot.letter) {
                slot.role = Role::OptionalDoubled;
            }
        }
        return true;
    }
    false
}

fn article_start(slots: &[Slot]) -> Option<usize> {
    let base_at = |index: usize| slots.get(index).map(|slot| slot.letter.base);
    let is_prefix = |index: usize| {
        slots
            .get(index)
            .is_some_and(|slot| PREFIXES.contains(&slot.letter.base) && !slot.letter.marks.sukun)
    };
    let candidates = [
        (0, true),
        (1, is_prefix(0)),
        (2, is_prefix(0) && is_prefix(1)),
    ];
    candidates
        .into_iter()
        .filter(|(_, allowed)| *allowed)
        .map(|(start, _)| start)
        .find(|&start| {
            base_at(start) == Some('ا')
                && base_at(start.saturating_add(1)) == Some('ل')
                && slots.len() >= start.saturating_add(4)
                && slots
                    .get(start.saturating_add(1))
                    .is_some_and(|lam| is_bare(&lam.letter) || lam.letter.marks.sukun)
        })
}

fn mark_article_lam(slots: &mut [Slot], lam_index: usize) {
    let next_index = lam_index.saturating_add(1);
    if slots.get(next_index).is_some_and(|next| {
        next.letter.base == 'ا' && next.letter.marks.vowel != Some(Vowel::Fatha)
    }) {
        if let Some(lam) = slots.get_mut(lam_index) {
            lam.letter.marks.vowel = Some(Vowel::Kasra);
        }
        if let Some(alif) = slots.get_mut(next_index) {
            alif.role = Role::Wasl;
        }
        return;
    }
    let next_is_sun = slots
        .get(lam_index.saturating_add(1))
        .is_some_and(|next| SUN_LETTERS.contains(&next.letter.base));
    if let Some(lam) = slots.get_mut(lam_index) {
        lam.role = if next_is_sun {
            Role::ArticleLamSun
        } else {
            Role::ArticleLamMoon
        };
    }
    if next_is_sun && let Some(next) = slots.get_mut(lam_index.saturating_add(1)) {
        next.letter.marks.shadda = true;
    }
}

fn split_doubled_article(slots: &[Slot]) -> Option<usize> {
    let start = match slots {
        [_, _, _] => 0,
        [prefix, _, _, _]
            if PREFIXES.contains(&prefix.letter.base) && !prefix.letter.marks.sukun =>
        {
            1
        }
        _ => return None,
    };
    let alif = slots.get(start)?;
    let lam = slots.get(start.saturating_add(1))?;
    let sun = slots.get(start.saturating_add(2))?;
    (alif.letter.base == 'ا'
        && lam.letter.base == 'ل'
        && (is_bare(&lam.letter) || lam.letter.marks.sukun)
        && SUN_LETTERS.contains(&sun.letter.base)
        && sun.letter.marks.vowel.is_none()
        && !sun.letter.marks.tanween)
        .then_some(start)
}

fn mark_article_and_wasl(slots: &mut [Slot], is_last_word: bool) {
    if is_last_word && let Some(start) = split_doubled_article(slots) {
        if let Some(alif) = slots.get_mut(start) {
            alif.role = Role::Wasl;
        }
        if let Some(lam) = slots.get_mut(start.saturating_add(1)) {
            lam.role = Role::ArticleLamSun;
        }
        if let Some(sun) = slots.get_mut(start.saturating_add(2)) {
            sun.letter.marks.shadda = false;
            sun.letter.marks.sukun = true;
        }
        return;
    }
    let lone_article = match slots {
        [alif, lam] => alif.letter.base == 'ا' && lam.letter.base == 'ل',
        [prefix, alif, lam] => {
            is_last_word
                && PREFIXES.contains(&prefix.letter.base)
                && alif.letter.base == 'ا'
                && lam.letter.base == 'ل'
                && (is_bare(&lam.letter) || lam.letter.marks.sukun)
        }
        _ => false,
    };
    if lone_article {
        let start = slots.len().saturating_sub(2);
        if let Some(alif) = slots.get_mut(start) {
            alif.role = Role::Wasl;
        }
        if let Some(lam) = slots.get_mut(start.saturating_add(1)) {
            lam.role = Role::ArticleLamMoon;
        }
        return;
    }
    if let Some(start) = article_start(slots) {
        if let Some(alif) = slots.get_mut(start) {
            alif.role = Role::Wasl;
        }
        mark_article_lam(slots, start.saturating_add(1));
        return;
    }
    let base_at = |index: usize| slots.get(index).map(|slot| slot.letter.base);
    let lam_lam = base_at(0) == Some('ل')
        && base_at(1) == Some('ل')
        && slots.len() >= 4
        && slots
            .first()
            .is_some_and(|first| matches!(first.letter.marks.vowel, None | Some(Vowel::Kasra)))
        && slots
            .get(1)
            .is_some_and(|lam| is_bare(&lam.letter) || lam.letter.marks.sukun);
    if lam_lam {
        mark_article_lam(slots, 1);
        return;
    }
    if base_at(0) == Some('ا') && slots.len() >= 3 {
        if let Some(alif) = slots.first_mut() {
            alif.role = Role::Wasl;
        }
        return;
    }
    let prefixed_wasl = slots
        .first()
        .is_some_and(|first| PREFIXES.contains(&first.letter.base))
        && base_at(1) == Some('ا')
        && slots
            .get(1)
            .is_some_and(|alif| match alif.letter.marks.vowel {
                Some(Vowel::Kasra | Vowel::Damma) => true,
                Some(Vowel::Fatha) => false,
                None => slots
                    .get(2)
                    .is_some_and(|next| next.letter.marks.sukun || next.letter.marks.shadda),
            });
    let first_is_prefix = slots
        .first()
        .is_some_and(|first| PREFIXES.contains(&first.letter.base));
    let second_is_alif = base_at(1) == Some('ا');
    if prefixed_wasl && let Some(alif) = slots.get_mut(1) {
        alif.role = Role::Wasl;
        return;
    }
    let may_be_wasl = first_is_prefix
        && second_is_alif
        && slots.len() >= MIN_PREFIXED_WASL_LETTERS
        && slots.iter().all(|slot| {
            is_bare(&slot.letter) && !slot.letter.marks.tanween && !slot.letter.marks.dagger_alif
        });
    if may_be_wasl && let Some(alif) = slots.get_mut(1) {
        alif.role = Role::OptionalWasl;
    }
}

fn vowel_bits(letter: &Letter) -> Option<(String, Spelled)> {
    let marks = letter.marks;
    let doubled = if marks.shadda { "0" } else { "" };
    if marks.vowel.is_some() || marks.dagger_alif {
        let (tail, spelled) = match (marks.tanween, marks.dagger_alif, marks.shadda) {
            (true, _, false) => ("10", Spelled::Nunated),
            (true, _, true) => ("10", Spelled::DoubledNunated),
            (false, true, _) => ("10", Spelled::Lengthened),
            (false, false, true) => ("1", Spelled::Doubled),
            (false, false, false) => ("1", Spelled::Plain),
        };
        return Some((format!("{doubled}{tail}"), spelled));
    }
    if marks.sukun {
        return Some(("0".to_string(), Spelled::Plain));
    }
    None
}

fn is_long_vowel_candidate(slots: &[Slot], index: usize) -> bool {
    let Some(slot) = slots.get(index) else {
        return false;
    };
    let is_last = index.saturating_add(1) == slots.len();
    match slot.letter.base {
        'ا' => index > 0 && slot.role == Role::Normal,
        'ى' => is_last && slot.letter.marks.vowel.is_none(),
        'و' | 'ي' => index > 0 && is_bare(&slot.letter) && !precedes_long_vowel(slots, index),
        _ => false,
    }
}

fn precedes_long_vowel(slots: &[Slot], index: usize) -> bool {
    let next_index = index.saturating_add(1);
    slots.get(next_index).is_some_and(|next| {
        let next_is_last = next_index.saturating_add(1) == slots.len();
        let silent_plural_alif =
            next_is_last && slots.get(index).is_some_and(|slot| slot.letter.base == 'و');
        (next.letter.base == 'ا' && next.role == Role::Normal && !silent_plural_alif)
            || (next.letter.base == 'ى' && next_is_last && next.letter.marks.vowel.is_none())
            || (is_bare(&next.letter)
                && (next.letter.base == 'ي' || (next.letter.base == 'و' && !next_is_last)))
    })
}

fn is_moving(letter: &Letter) -> bool {
    letter.marks.vowel.is_some() || letter.marks.dagger_alif
}

fn consonant_choices(slots: &[Slot], index: usize) -> Vec<Choice> {
    let Some(slot) = slots.get(index) else {
        return vec![Choice::silent()];
    };
    let letter = &slot.letter;
    let is_last = index.saturating_add(1) == slots.len();
    let previous = index.checked_sub(1).and_then(|before| slots.get(before));
    if let Some((bits, spelled)) = vowel_bits(letter) {
        let pronoun_ha = is_last
            && letter.base == 'ه'
            && !letter.marks.tanween
            && matches!(letter.marks.vowel, Some(Vowel::Damma | Vowel::Kasra))
            && previous.is_some();
        let after_moving = previous.is_some_and(|before| {
            is_moving(&before.letter)
                || (index == 1 && is_bare(&before.letter) && before.role == Role::Normal)
        });
        let plural_mim = is_last
            && letter.base == 'م'
            && previous.is_some_and(|before| matches!(before.letter.base, 'ه' | 'ك' | 'ت'));
        if pronoun_ha && !after_moving && bits == "1" {
            return vec![
                Choice::new(&bits, 0, spelled),
                Choice::new("10", 1, Spelled::Lengthened),
            ];
        }
        if (pronoun_ha && after_moving) || (plural_mim && bits == "1") {
            return vec![
                Choice::new(&bits, 0, spelled),
                Choice::new(&format!("{bits}0"), 0, Spelled::Lengthened),
            ];
        }
        if plural_mim && bits == "0" {
            return vec![
                Choice::new("0", 0, spelled),
                Choice::new("10", 1, Spelled::Lengthened),
            ];
        }
        return vec![Choice::new(&bits, 0, spelled)];
    }
    if letter.marks.shadda {
        let mut choices = vec![Choice::new("01", 0, Spelled::Doubled)];
        if is_last {
            choices.push(Choice::new("010", 1, Spelled::DoubledNunated));
        }
        return choices;
    }
    if index == 0 || is_long_vowel_candidate(slots, index.saturating_add(1)) {
        return vec![Choice::new("1", 0, Spelled::Plain)];
    }
    let mut choices = vec![
        Choice::new("1", 0, Spelled::Plain),
        Choice::new("0", 0, Spelled::Plain),
    ];
    if is_last {
        choices.push(Choice::new("10", 1, Spelled::Nunated));
    }
    choices
}

fn letter_choices(slots: &[Slot], index: usize, part_start: bool) -> Vec<Choice> {
    let Some(slot) = slots.get(index) else {
        return vec![Choice::silent()];
    };
    let previous = index.checked_sub(1).and_then(|before| slots.get(before));
    let is_last = index.saturating_add(1) == slots.len();
    match slot.role {
        Role::Silent | Role::ArticleLamSun => return vec![Choice::silent()],
        Role::Wasl if part_start && index == 0 => return vec![Choice::new("1", 0, Spelled::Plain)],
        Role::Wasl => return vec![Choice::silent()],
        Role::ArticleLamMoon => return vec![Choice::new("0", 0, Spelled::Plain)],
        Role::OptionalSilent => {
            return vec![Choice::silent(), Choice::new("0", 0, Spelled::LongVowel)];
        }
        Role::OptionalWasl => {
            return vec![
                Choice::new("0", 0, Spelled::LongVowel),
                Choice::new("", PREFIXED_WASL_COST, Spelled::Silent),
            ];
        }
        Role::Normal | Role::OptionalDoubled => {}
    }
    let after_tanween = previous.is_some_and(|before| before.letter.marks.tanween);
    match slot.letter.base {
        'آ' => vec![Choice::new("10", 0, Spelled::Lengthened)],
        'ا' if index > 0 => {
            let after_plural_waw =
                is_last && previous.is_some_and(|before| before.letter.base == 'و');
            if after_tanween || after_plural_waw {
                vec![Choice::silent()]
            } else {
                vec![Choice::new("0", 0, Spelled::LongVowel)]
            }
        }
        'ى' if is_long_vowel_candidate(slots, index) => {
            if after_tanween {
                vec![Choice::silent()]
            } else {
                vec![Choice::new("0", 0, Spelled::LongVowel)]
            }
        }
        'و' | 'ي' if is_long_vowel_candidate(slots, index) => {
            let long_vowel = if slot.letter.base == 'و' {
                Vowel::Damma
            } else {
                Vowel::Kasra
            };
            match previous.and_then(|before| before.letter.marks.vowel) {
                Some(vowel) if vowel == long_vowel => {
                    vec![Choice::new("0", 0, Spelled::LongVowel)]
                }
                Some(_) => vec![Choice::new("0", 0, Spelled::Plain)],
                None if previous.is_some_and(|before| before.letter.marks.sukun) => {
                    consonant_choices(slots, index)
                }
                None if previous.is_some_and(|before| matches!(before.letter.base, 'و' | 'ي'))
                    && precedes_long_vowel(slots, index.saturating_sub(1)) =>
                {
                    vec![Choice::new("0", 0, Spelled::LongVowel)]
                }
                None => vec![
                    Choice::new("0", 0, Spelled::LongVowel),
                    Choice::new("1", 0, Spelled::Plain),
                ],
            }
        }
        _ => consonant_choices(slots, index),
    }
}

fn drop_into_wasl(choices: &mut [Choice]) {
    for choice in choices.iter_mut() {
        if !choice.bits.ends_with('0') {
            continue;
        }
        choice.bits.pop();
        if matches!(choice.spelled, Spelled::LongVowel) {
            choice.spelled = Spelled::Silent;
        } else if !matches!(choice.spelled, Spelled::Lengthened) {
            choice.bits.push('1');
        }
    }
}

fn lengthen_at_part_end(choices: &mut [Choice]) {
    for choice in choices.iter_mut() {
        if choice.bits.ends_with('1') {
            choice.bits.push('0');
            choice.spelled = Spelled::Lengthened;
        }
    }
}

fn dedupe(choices: Vec<Choice>) -> Vec<Choice> {
    let mut kept: Vec<Choice> = Vec::new();
    for choice in choices {
        match kept
            .iter_mut()
            .find(|existing| existing.bits == choice.bits)
        {
            Some(existing) if existing.cost > choice.cost => *existing = choice,
            Some(_) => {}
            None => kept.push(choice),
        }
    }
    kept
}

fn repairs(slots: &[Slot], index: usize) -> Vec<Choice> {
    let inside_word = index > 0 && index.saturating_add(1) < slots.len();
    let Some(slot) = slots.get(index).filter(|_| inside_word) else {
        return Vec::new();
    };
    if slot.role != Role::Normal || matches!(slot.letter.base, 'ا' | 'ى' | 'آ') {
        return Vec::new();
    }
    let marks = slot.letter.marks;
    if marks.tanween || marks.dagger_alif {
        return Vec::new();
    }
    let before_long_vowel = is_long_vowel_candidate(slots, index.saturating_add(1));
    match (marks.vowel.is_some(), marks.sukun, marks.shadda) {
        (true, _, false) if before_long_vowel => vec![Choice::repair("01", Spelled::Doubled)],
        (true, _, false) => vec![
            Choice::repair("0", Spelled::Plain),
            Choice::repair("01", Spelled::Doubled),
        ],
        (false, true, false) => vec![Choice::repair("1", Spelled::Plain)],
        (true, _, true) => vec![Choice::repair("1", Spelled::Plain)],
        _ => Vec::new(),
    }
}

fn is_written(letter: &Letter) -> bool {
    let marks = letter.marks;
    !letter.filled
        && (marks.vowel.is_some()
            || marks.sukun
            || marks.shadda
            || marks.tanween
            || marks.dagger_alif)
}

const MIN_PREFIXED_WASL_LETTERS: usize = 5;
const NEVER_DOUBLED: [char; 10] = ['ا', 'ى', 'ة', 'آ', 'أ', 'إ', 'ؤ', 'ئ', 'ء', 'ٱ'];

fn doublings(slots: &[Slot], index: usize) -> Vec<Choice> {
    let Some(slot) = slots.get(index).filter(|_| index > 0) else {
        return Vec::new();
    };
    let marks = slot.letter.marks;
    if slot.role != Role::Normal
        || NEVER_DOUBLED.contains(&slot.letter.base)
        || marks.shadda
        || marks.sukun
        || marks.tanween
        || marks.dagger_alif
    {
        return Vec::new();
    }
    let mut choices = vec![Choice::new("01", DOUBLING_COST, Spelled::Doubled)];
    if index.saturating_add(1) == slots.len() {
        choices.push(Choice::new(
            "010",
            DOUBLING_COST.saturating_add(1),
            Spelled::DoubledNunated,
        ));
    }
    choices
}

fn moving_glide(slots: &[Slot], index: usize, choices: &[Choice]) -> Option<Choice> {
    let slot = slots.get(index).filter(|_| index > 0)?;
    let is_glide = matches!(slot.letter.base, 'و' | 'ي')
        && slot.role == Role::Normal
        && is_bare(&slot.letter)
        && !slot.letter.marks.tanween;
    let only_still = choices.iter().all(|choice| choice.bits == "0");
    (is_glide && only_still).then(|| Choice::new("1", MOVING_GLIDE_COST, Spelled::Plain))
}

fn is_prefixed_huwa(slots: &[Slot]) -> bool {
    let bases: Vec<char> = slots.iter().map(|slot| slot.letter.base).collect();
    matches!(bases.as_slice(), ['و' | 'ف' | 'ل', 'ه', 'و' | 'ي'])
}

pub(crate) const DIALECT_SHORTENING_COST: u16 = 1;

pub(crate) fn speak_dialect(words: &[Word], sounded: &mut [Sounded]) {
    let mut start: usize = 0;
    for word in words {
        let first = word.letters.first();
        let clusters = first.is_some_and(|letter| {
            !matches!(letter.base, 'ا' | 'أ' | 'إ' | 'آ' | 'ى')
                && letter.marks.vowel.is_none()
                && !letter.marks.shadda
                && !letter.marks.tanween
        });
        if clusters && let Some(letter) = sounded.get_mut(start) {
            let bits = if start == 0 { "" } else { "0" };
            if letter.choices.iter().any(|choice| !choice.bits.is_empty())
                && !letter.choices.iter().any(|choice| choice.bits == bits)
            {
                letter.choices.push(Choice::new(bits, 0, Spelled::Plain));
            }
        }
        start = start.saturating_add(word.letters.len());
    }
    let mut after_long_vowel = false;
    for letter in sounded.iter_mut() {
        if after_long_vowel
            && letter.choices.iter().any(|choice| choice.bits == "0")
            && !letter.choices.iter().any(|choice| choice.bits == "1")
        {
            letter.choices.push(Choice::new("1", 0, Spelled::Plain));
        }
        after_long_vowel = letter
            .choices
            .iter()
            .any(|choice| choice.spelled == Spelled::LongVowel && choice.bits == "0");
    }
    for letter in sounded.iter_mut() {
        if letter
            .choices
            .iter()
            .any(|choice| choice.spelled == Spelled::LongVowel && choice.bits == "0")
            && !letter.choices.iter().any(|choice| choice.bits.is_empty())
        {
            letter
                .choices
                .push(Choice::new("", DIALECT_SHORTENING_COST, Spelled::Silent));
        }
    }
}

pub(crate) fn sound_part(words: &[Word], irregular: &IrregularWords) -> Vec<Sounded> {
    sound_words(words, irregular, true)
}

pub(crate) fn sound_words(
    words: &[Word],
    irregular: &IrregularWords,
    ends_part: bool,
) -> Vec<Sounded> {
    let mut sounded: Vec<Sounded> = Vec::new();
    for (word_index, word) in words.iter().enumerate() {
        let mut slots: Vec<Slot> = word
            .letters
            .iter()
            .map(|letter| Slot {
                letter: letter.clone(),
                role: Role::Normal,
            })
            .collect();
        let is_irregular = apply_irregular(&mut slots, irregular);
        mark_article_and_wasl(&mut slots, word_index.saturating_add(1) == words.len());
        let unwritten = !is_irregular && !word.letters.iter().any(is_written);
        let starts_with_wasl = slots.first().is_some_and(|first| first.role == Role::Wasl);
        if word_index > 0
            && starts_with_wasl
            && let Some(previous) = sounded
                .iter_mut()
                .rev()
                .find(|letter| letter.choices.iter().any(|choice| !choice.bits.is_empty()))
        {
            drop_into_wasl(&mut previous.choices);
        }
        for index in 0..slots.len() {
            let mut choices = letter_choices(&slots, index, word_index == 0);
            if slots
                .get(index)
                .is_some_and(|slot| slot.role == Role::OptionalDoubled)
            {
                choices.push(Choice::new("01", 0, Spelled::Doubled));
            }
            if index == 1 && is_prefixed_huwa(&slots) {
                choices.push(Choice::new("0", 0, Spelled::Plain));
            }
            if unwritten {
                let moving = moving_glide(&slots, index, &choices);
                choices.extend(moving);
                choices.extend(doublings(&slots, index));
            }
            choices.extend(repairs(&slots, index));
            if let Some(slot) = slots.get(index) {
                sounded.push(Sounded {
                    letter: slot.letter.base,
                    vowel: slot.letter.marks.vowel,
                    source: slot.letter.source.clone(),
                    choices,
                });
            }
        }
    }
    if ends_part
        && let Some(last) = sounded
            .iter_mut()
            .rev()
            .find(|letter| letter.choices.iter().any(|choice| !choice.bits.is_empty()))
    {
        lengthen_at_part_end(&mut last.choices);
    }
    for letter in &mut sounded {
        letter.choices = dedupe(std::mem::take(&mut letter.choices));
    }
    sounded
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::text::normalize_part;

    fn sounds(part: &str) -> Vec<Sounded> {
        let irregular = IrregularWords::load().unwrap();
        sound_part(&normalize_part(part).words, &irregular)
    }

    fn scansions(part: &str) -> Vec<String> {
        let mut paths = vec![String::new()];
        for sounded in sounds(part) {
            paths = paths
                .iter()
                .flat_map(|path| {
                    sounded
                        .choices
                        .iter()
                        .filter(|choice| !choice.repaired)
                        .map(move |choice| format!("{path}{}", choice.bits))
                })
                .collect();
        }
        paths
    }

    fn dialect_readings(part: &str) -> Vec<(String, u16)> {
        let irregular = IrregularWords::load().unwrap();
        let words = normalize_part(part).words;
        let mut sounded = sound_part(&words, &irregular);
        speak_dialect(&words, &mut sounded);
        let mut paths = vec![(String::new(), 0_u16)];
        for letter in sounded {
            paths = paths
                .iter()
                .flat_map(|(path, cost)| {
                    letter
                        .choices
                        .iter()
                        .filter(|choice| !choice.repaired)
                        .map(move |choice| {
                            (
                                format!("{path}{}", choice.bits),
                                cost.saturating_add(choice.cost),
                            )
                        })
                })
                .collect();
        }
        paths
    }

    #[test]
    fn in_dialect_a_bare_first_letter_inside_a_part_may_be_still() {
        assert!(dialect_readings("يَا نْكُونْ").contains(&("100100".to_string(), 0)));
    }

    #[test]
    fn in_dialect_a_bare_first_letter_of_a_part_may_be_silent() {
        assert!(dialect_readings("حْنَا").contains(&("10".to_string(), 0)));
    }

    #[test]
    fn in_dialect_a_long_vowel_may_shorten_at_a_cost() {
        assert!(dialect_readings("يَا رَبْ").contains(&("110".to_string(), 1)));
    }

    #[test]
    fn in_dialect_a_still_letter_after_a_long_vowel_may_count_as_a_short_syllable() {
        let readings = dialect_readings("قَالْ لِي");
        assert!(readings.contains(&("10110".to_string(), 0)), "{readings:?}");
    }

    fn only_scansion(part: &str) -> String {
        let all = scansions(part);
        assert_eq!(all.len(), 1, "{part} has several readings: {all:?}");
        all.into_iter().next().unwrap()
    }

    #[test]
    fn a_marked_letter_inside_a_word_may_take_another_reading_at_a_repair_cost() {
        let ba = sounds("نَبْكِ").into_iter().nth(1).unwrap();
        let repaired: Vec<(&str, u16)> = ba
            .choices
            .iter()
            .filter(|choice| choice.repaired)
            .map(|choice| (choice.bits.as_str(), choice.cost))
            .collect();
        assert_eq!(repaired, vec![("1", REPAIR_COST)]);
    }

    #[test]
    fn the_first_and_last_letters_of_a_word_are_never_repaired() {
        let letters = sounds("نَبْكِ");
        assert!(
            [letters.first().unwrap(), letters.last().unwrap()]
                .iter()
                .all(|letter| letter.choices.iter().all(|choice| !choice.repaired))
        );
    }

    #[test]
    fn tanween_before_shadda_keeps_the_shadda() {
        assert_eq!(only_scansion("مِنْ عَدِي\u{64d}\u{651}"), "1011010");
    }

    #[test]
    fn a_hamzat_al_wasl_after_a_voweled_fa_is_silent() {
        assert_eq!(only_scansion("فَاعْجِلْ"), "1010");
    }

    #[test]
    fn a_fully_marked_tawil_part_scans_to_its_feet() {
        assert_eq!(
            only_scansion("قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ"),
            "11010110101011010110110"
        );
    }

    #[test]
    fn a_final_ha_stays_short_when_the_meter_needs_it() {
        assert!(scansions("وَأَكْرَهُ أَنْ").contains(&"1101110".to_string()));
    }

    #[test]
    fn a_pronoun_ha_after_a_moving_letter_may_lengthen() {
        let all = scansions("بِهِ نَزَلْ");
        assert!(all.contains(&"11110".to_string()));
        assert!(all.contains(&"110110".to_string()));
    }

    #[test]
    fn the_alif_after_waw_al_jamaa_is_silent() {
        assert_eq!(only_scansion("تَأْخُذُوا"), "10110");
    }

    #[test]
    fn the_waw_of_amr_is_silent() {
        assert_eq!(only_scansion("عَمْرٍو"), "1010");
    }

    #[test]
    fn a_fatha_on_the_alif_of_lam_alif_keeps_its_long_vowel() {
        assert_eq!(only_scansion("الخِلاَجِ"), "1011010");
    }

    #[test]
    fn the_lam_of_the_article_assimilates_into_a_sun_letter() {
        assert_eq!(only_scansion("وَالشَّمْسِ"), "101010");
    }

    #[test]
    fn an_article_with_half_a_doubled_sun_letter_at_the_end_of_a_part_drops_its_lam() {
        assert_eq!(only_scansion("صُرُوفُ الدْ"), "11010");
        assert_eq!(only_scansion("صُرُوفُ الد"), "11010");
    }

    #[test]
    fn the_lam_of_the_article_stays_before_a_moon_letter() {
        assert_eq!(only_scansion("وَالْقَمَرِ"), "101110");
    }

    #[test]
    fn a_long_vowel_before_a_hamzat_al_wasl_drops() {
        assert_eq!(only_scansion("فِي البَيْتِ"), "101010");
    }

    #[test]
    fn a_long_vowel_written_with_a_sukun_before_a_hamzat_al_wasl_drops() {
        assert_eq!(only_scansion("قُوْمِيْ اصْبَحِيْنِيْ"), "101011010");
    }

    #[test]
    fn a_still_letter_before_a_hamzat_al_wasl_moves() {
        assert_eq!(only_scansion("قَدْ اسْتَوَى"), "110110");
    }

    #[test]
    fn a_hamzat_al_wasl_at_the_start_of_a_part_is_pronounced() {
        assert_eq!(only_scansion("اسْتَوَى"), "10110");
    }

    #[test]
    fn madda_is_a_hamza_and_a_long_vowel() {
        assert_eq!(only_scansion("آمَنَ"), "10110");
    }

    #[test]
    fn a_dagger_alif_is_a_long_vowel() {
        assert_eq!(only_scansion("هٰذَا"), "1010");
    }

    #[test]
    fn an_unmarked_irregular_word_takes_its_spelling_from_the_word_list() {
        assert_eq!(only_scansion("هذا"), "1010");
    }

    #[test]
    fn the_name_of_god_doubles_its_lam_and_lengthens_it() {
        assert_eq!(only_scansion("بِاللهِ"), "101010");
    }

    #[test]
    fn tanween_in_mid_part_is_a_still_nun() {
        assert_eq!(only_scansion("حَبِيبٍ مَضَى"), "11010110");
    }

    #[test]
    fn an_alif_maqsura_after_tanween_is_silent() {
        assert_eq!(only_scansion("هُدًى"), "110");
    }

    #[test]
    fn a_mim_of_the_plural_may_lengthen() {
        let all = scansions("لَهُمْ دَارٌ");
        assert!(all.contains(&"1101010".to_string()));
        assert!(all.contains(&"11101010".to_string()));
    }

    #[test]
    fn an_unmarked_waw_before_a_long_alif_is_a_moving_consonant() {
        assert_eq!(only_scansion("فَوارِسَ"), "110110");
    }

    #[test]
    fn an_unmarked_ya_before_a_long_alif_is_a_moving_consonant() {
        assert_eq!(only_scansion("زِيادِ"), "11010");
    }

    #[test]
    fn an_unmarked_waw_before_a_final_alif_maqsura_is_a_moving_consonant() {
        assert_eq!(only_scansion("سِوى قِ"), "11010");
    }

    #[test]
    fn a_pronoun_ha_after_an_unmarked_first_letter_may_lengthen() {
        assert!(scansions("لهُ عِناجٌ").contains(&"11011010".to_string()));
    }

    #[test]
    fn a_pronoun_ha_after_a_long_vowel_may_lengthen_at_a_cost() {
        let sounded = sounds("ضَمَمْناهُ إِلى");
        let ha = sounded.iter().find(|letter| letter.letter == 'ه').unwrap();
        let readings: Vec<(&str, u16)> = ha
            .choices
            .iter()
            .filter(|choice| !choice.repaired)
            .map(|choice| (choice.bits.as_str(), choice.cost))
            .collect();
        assert_eq!(readings, vec![("1", 0), ("10", 1)]);
    }

    #[test]
    fn a_pronoun_ha_after_a_still_letter_may_lengthen_at_a_cost() {
        assert!(scansions("مِنْهُ نَزَلْ").contains(&"1010110".to_string()));
    }

    #[test]
    fn a_bare_alif_with_kasra_after_a_prefix_is_a_hamzat_al_wasl() {
        assert_eq!(only_scansion("فَاِدْفَعُوها"), "1011010");
    }

    #[test]
    fn an_unmarked_waw_before_an_unmarked_long_ya_is_a_moving_consonant() {
        assert_eq!(only_scansion("طَويلٌ"), "11010");
    }

    #[test]
    fn the_ha_of_huwa_after_wa_may_be_still_even_when_marked() {
        let sounded = sounds("وَهُوَ");
        let ha = sounded.get(1).unwrap();
        let bits: Vec<&str> = ha
            .choices
            .iter()
            .filter(|choice| !choice.repaired)
            .map(|choice| choice.bits.as_str())
            .collect();
        assert_eq!(bits, vec!["1", "0"]);
    }

    #[test]
    fn the_ha_of_a_bare_huwa_stays_moving() {
        let sounded = sounds("هُوَ");
        let ha = sounded.first().unwrap();
        let bits: Vec<&str> = ha
            .choices
            .iter()
            .map(|choice| choice.bits.as_str())
            .collect();
        assert_eq!(bits, vec!["1"]);
    }

    #[test]
    fn an_unmarked_alladhi_doubles_its_lam() {
        assert_eq!(only_scansion("الذي"), "10110");
        assert_eq!(only_scansion("الذِي"), "10110");
    }

    #[test]
    fn alladhi_after_a_prefix_keeps_its_doubled_lam() {
        assert_eq!(only_scansion("بِالَّذي"), "10110");
    }

    #[test]
    fn a_lone_article_at_the_end_of_a_part_closes_the_part() {
        assert_eq!(only_scansion("عَنْ ال"), "110");
    }

    #[test]
    fn the_ba_of_ibn_written_without_alif_is_still() {
        assert_eq!(only_scansion("عَلِيُّ بنُ عَمْرٍو"), "1101011010");
    }

    #[test]
    fn an_unmarked_waw_before_a_final_ya_is_a_moving_consonant() {
        assert_eq!(only_scansion("ذَوي"), "110");
    }

    #[test]
    fn a_bare_alif_right_after_the_article_is_a_wasl_and_the_lam_moves() {
        assert_eq!(only_scansion("الانْتِظارُ"), "11011010");
    }

    #[test]
    fn al_ard_written_without_hamza_keeps_its_hamza() {
        assert_eq!(only_scansion("الارْضُ"), "101010");
    }

    #[test]
    fn lakinnahu_has_a_long_a_and_a_doubled_nun() {
        assert_eq!(only_scansion("لكنه"), "1010110");
    }

    #[test]
    fn idha_written_without_hamza_is_not_a_wasl() {
        assert_eq!(only_scansion("قَالَ اذا"), "101110");
    }

    #[test]
    fn hatta_without_shadda_still_doubles_its_ta() {
        assert_eq!(only_scansion("حتى"), "1010");
    }

    #[test]
    fn a_bare_in_may_be_read_as_inna() {
        let sounded = sounds("ان كان");
        let nun = sounded.get(1).unwrap();
        assert!(nun.choices.iter().any(|choice| choice.bits == "01"));
        assert!(nun.choices.iter().any(|choice| choice.bits == "0"));
    }

    #[test]
    fn kana_after_wa_is_not_split_into_prefixes_and_in() {
        assert_eq!(only_scansion("وَكانَ زَيْدٌ"), "11011010");
    }

    #[test]
    fn kullama_doubles_its_lam() {
        assert_eq!(only_scansion("كلما زَيْدٌ"), "101101010");
    }

    #[test]
    fn a_hamzat_al_wasl_after_fa_before_a_still_sad_is_silent() {
        assert_eq!(only_scansion("فَاصْلَياها"), "1011010");
    }

    #[test]
    fn an_unmarked_consonant_may_move_or_be_still_at_no_cost() {
        let sounded = sounds("كَتب");
        let ta = sounded.get(1).unwrap();
        let bits: Vec<(&str, u16)> = ta
            .choices
            .iter()
            .map(|choice| (choice.bits.as_str(), choice.cost))
            .collect();
        assert_eq!(bits, vec![("1", 0), ("0", 0)]);
    }

    #[test]
    fn a_consonant_before_a_long_alif_moves() {
        let sounded = sounds("قال");
        assert_eq!(sounded.first().unwrap().choices.len(), 1);
        assert_eq!(sounded.first().unwrap().choices.first().unwrap().bits, "1");
    }

    fn choice_costs(part: &str, letter: usize) -> Vec<(String, u16)> {
        sounds(part)
            .into_iter()
            .nth(letter)
            .unwrap()
            .choices
            .into_iter()
            .filter(|choice| !choice.repaired)
            .map(|choice| (choice.bits, choice.cost))
            .collect()
    }

    #[test]
    fn a_letter_inside_a_word_without_written_marks_may_be_doubled_at_a_cost() {
        assert!(choice_costs("تفاحا", 1).contains(&("01".to_string(), DOUBLING_COST)));
        assert!(choice_costs("زفوها", 1).contains(&("01".to_string(), DOUBLING_COST)));
    }

    #[test]
    fn a_ya_inside_a_word_without_written_marks_may_be_a_doubled_consonant_at_a_cost() {
        assert!(choice_costs("أيام", 1).contains(&("01".to_string(), DOUBLING_COST)));
    }

    #[test]
    fn the_last_letter_of_a_word_without_written_marks_may_be_doubled_at_a_cost() {
        assert!(choice_costs("ضر من", 1).contains(&("01".to_string(), DOUBLING_COST)));
    }

    #[test]
    fn the_first_letter_of_a_word_is_never_doubled() {
        assert!(!choice_costs("ضر", 0).iter().any(|(bits, _)| bits == "01"));
    }

    #[test]
    fn a_letter_of_a_word_with_a_written_mark_is_not_doubled() {
        assert!(
            !choice_costs("تُفاحا", 1)
                .iter()
                .any(|(bits, _)| bits == "01")
        );
    }

    #[test]
    fn an_alif_or_a_ta_marbuta_is_never_doubled() {
        assert!(
            !choice_costs("تفاحة", 2)
                .iter()
                .any(|(bits, _)| bits.starts_with("01"))
        );
        assert!(
            !choice_costs("تفاحة من", 4)
                .iter()
                .any(|(bits, _)| bits.starts_with("01"))
        );
    }

    #[test]
    fn a_bare_alif_after_a_prefix_in_a_word_without_marks_may_be_a_hamzat_al_wasl_at_a_cost() {
        let alif = choice_costs("وانحاز", 1);
        assert!(
            alif.contains(&(String::new(), PREFIXED_WASL_COST)),
            "{alif:?}"
        );
        assert!(alif.contains(&("0".to_string(), 0)), "{alif:?}");
    }

    #[test]
    fn a_bare_alif_after_a_prefix_in_a_short_word_stays_a_long_vowel() {
        assert_eq!(choice_costs("واحد", 1), vec![("0".to_string(), 0)]);
    }

    #[test]
    fn a_bare_lakin_may_end_in_a_still_nun_or_a_doubled_nun() {
        let nun = choice_costs("ولكن من", 3);
        assert!(nun.contains(&("0".to_string(), 0)), "{nun:?}");
        assert!(nun.contains(&("01".to_string(), 0)), "{nun:?}");
    }

    fn filled_choice_costs(part: &str, letter: usize) -> Vec<(String, u16)> {
        let irregular = IrregularWords::load().unwrap();
        let mut words = normalize_part(part).words;
        for filled in words.iter_mut().flat_map(|word| word.letters.iter_mut()) {
            filled.filled = true;
        }
        sound_part(&words, &irregular)
            .into_iter()
            .nth(letter)
            .unwrap()
            .choices
            .into_iter()
            .filter(|choice| !choice.repaired)
            .map(|choice| (choice.bits, choice.cost))
            .collect()
    }

    #[test]
    fn a_ya_after_a_kasra_that_the_word_table_filled_may_be_a_moving_consonant_at_a_cost() {
        let ya = filled_choice_costs("رَضِيت", 2);
        assert!(ya.contains(&("0".to_string(), 0)), "{ya:?}");
        assert!(ya.contains(&("1".to_string(), MOVING_GLIDE_COST)), "{ya:?}");
    }

    #[test]
    fn a_ya_after_a_fatha_that_the_word_table_filled_may_be_a_moving_consonant_at_a_cost() {
        let ya = filled_choice_costs("وَيعصي", 1);
        assert!(ya.contains(&("1".to_string(), MOVING_GLIDE_COST)), "{ya:?}");
    }

    #[test]
    fn a_ya_after_a_written_kasra_stays_a_long_vowel() {
        assert_eq!(choice_costs("رَضِيت", 2), vec![("0".to_string(), 0)]);
    }

    #[test]
    fn a_reading_that_costs_does_not_make_a_letter_a_guess() {
        let irregular = IrregularWords::load().unwrap();
        let mut words = normalize_part("رَضِيت").words;
        for filled in words.iter_mut().flat_map(|word| word.letters.iter_mut()) {
            filled.filled = true;
        }
        let ya = sound_part(&words, &irregular).into_iter().nth(2).unwrap();
        assert!(!ya.is_guessed());
        let ta = sounds("كَتب").into_iter().nth(1).unwrap();
        assert!(ta.is_guessed());
    }
}
