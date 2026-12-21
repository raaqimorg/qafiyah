use std::collections::HashMap;

use crate::arudi::{Choice, IrregularWords, Sounded, Spelled, sound_part, speak_dialect};
use crate::meters::{Accept, Meters, PartKind, Trie};
use crate::text::Word;
use crate::text::{Vowel, normalize_part};
use crate::words::WordTable;
use std::ops::Range;

use crate::meters::Shape;
use crate::text::SuspectMark;

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AbstainReason {
    NoMeterFits,
    TooClose,
    NeedsDiacritics,
    TooShort,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case", tag = "kind", content = "reason")]
pub enum Verdict {
    Detected,
    Ambiguous,
    Abstained(AbstainReason),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Evidence {
    Diacritics,
    PartialDiacritics,
    LettersOnly,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MatchKind {
    Exact,
    Licensed,
    Repaired,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct ScannedFoot {
    pub foot: String,
    pub foot_name: String,
    pub variation: String,
    pub pattern: String,
    pub text_range: Range<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct PartScan {
    pub scansion: String,
    pub arudi_writing: String,
    pub feet: Vec<ScannedFoot>,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct MeterCandidate {
    pub meter: String,
    pub shape: Shape,
    pub shape_slug: Option<String>,
    pub match_kind: MatchKind,
    pub cost: u16,
    pub margin: u16,
    pub ambiguous_with: Vec<String>,
    pub parts: Vec<PartScan>,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct VerseScan {
    pub verdict: Verdict,
    pub evidence: Evidence,
    pub candidates: Vec<MeterCandidate>,
    pub suspect_marks: Vec<SuspectMark>,
}

pub struct VerseText<'a> {
    pub parts: &'a [&'a str],
    pub is_opening: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Reading {
    Classical,
    Dialect,
}

fn sound_as(words: &[Word], irregular: &IrregularWords, reading: Reading) -> Vec<Sounded> {
    let mut sounded = sound_part(words, irregular);
    if reading == Reading::Dialect {
        speak_dialect(words, &mut sounded);
    }
    sounded
}

pub(crate) const COST_BUDGET: u16 = 6;
pub(crate) const DETECT_MARGIN: u16 = 1;
const MAX_CANDIDATES: usize = 3;

struct Entry {
    previous: Option<usize>,
    choice: usize,
}

struct PartMatch {
    cost: u16,
    accept: Accept,
    path: Vec<usize>,
}

fn walk(trie: &Trie, node: u32, bits: &str) -> Option<u32> {
    bits.chars()
        .try_fold(node, |current, bit| trie.step(current, bit))
}

fn decode(sounded: &[Sounded], trie: &Trie) -> HashMap<usize, PartMatch> {
    let mut arena: Vec<Entry> = Vec::new();
    let mut frontier: HashMap<u32, (u16, Option<usize>)> = HashMap::from([(Trie::ROOT, (0, None))]);
    for letter in sounded {
        let mut next: HashMap<u32, (u16, Option<usize>)> = HashMap::new();
        for (&node, &(cost, entry)) in &frontier {
            for (index, choice) in letter.choices.iter().enumerate() {
                let Some(reached) = walk(trie, node, &choice.bits) else {
                    continue;
                };
                let total = cost.saturating_add(choice.cost);
                if next.get(&reached).is_some_and(|&(best, _)| best <= total) {
                    continue;
                }
                arena.push(Entry {
                    previous: entry,
                    choice: index,
                });
                next.insert(reached, (total, Some(arena.len().saturating_sub(1))));
            }
        }
        frontier = next;
    }
    let mut matches: HashMap<usize, PartMatch> = HashMap::new();
    for (&node, &(cost, entry)) in &frontier {
        for accept in trie.accepts(node) {
            let total = cost.saturating_add(accept.cost);
            if matches
                .get(&accept.form)
                .is_some_and(|best| best.cost <= total)
            {
                continue;
            }
            let mut path = Vec::new();
            let mut cursor = entry;
            while let Some(current) = cursor.and_then(|index| arena.get(index)) {
                path.push(current.choice);
                cursor = current.previous;
            }
            path.reverse();
            matches.insert(
                accept.form,
                PartMatch {
                    cost: total,
                    accept: accept.clone(),
                    path,
                },
            );
        }
    }
    matches
}

fn decode_part(
    sounded: &[Sounded],
    meters: &Meters,
    kinds: &[PartKind],
) -> HashMap<usize, PartMatch> {
    let mut best: HashMap<usize, PartMatch> = HashMap::new();
    for &kind in kinds {
        for (form, found) in decode(sounded, meters.trie(kind)) {
            if best
                .get(&form)
                .is_none_or(|existing| existing.cost > found.cost)
            {
                best.insert(form, found);
            }
        }
    }
    best
}

fn chosen<'a>(sounded: &'a [Sounded], path: &[usize]) -> Vec<(&'a Sounded, &'a Choice)> {
    sounded
        .iter()
        .zip(path)
        .filter_map(|(letter, &index)| letter.choices.get(index).map(|choice| (letter, choice)))
        .collect()
}

fn spell(letter: &Sounded, choice: &Choice) -> String {
    let base = letter.letter;
    match choice.spelled {
        Spelled::Silent => String::new(),
        Spelled::Plain | Spelled::LongVowel => base.to_string(),
        Spelled::Doubled => format!("{base}{base}"),
        Spelled::Nunated => format!("{base}ن"),
        Spelled::DoubledNunated => format!("{base}{base}ن"),
        Spelled::Lengthened => {
            let long = match letter.vowel {
                Some(Vowel::Damma) => 'و',
                Some(Vowel::Kasra) => 'ي',
                Some(Vowel::Fatha) | None => 'ا',
            };
            format!("{base}{long}")
        }
    }
}

fn part_scan(sounded: &[Sounded], found: &PartMatch) -> PartScan {
    let picks = chosen(sounded, &found.path);
    let mut scansion = String::new();
    let mut bit_sources: Vec<Range<usize>> = Vec::new();
    let mut arudi_writing = String::new();
    for (letter, choice) in &picks {
        scansion.push_str(&choice.bits);
        bit_sources.extend(choice.bits.chars().map(|_| letter.source.clone()));
        arudi_writing.push_str(&spell(letter, choice));
    }
    let mut offset: usize = 0;
    let mut feet = Vec::new();
    for foot in &found.accept.feet {
        let end = offset.saturating_add(foot.pattern.len());
        let start_byte = bit_sources.get(offset).map_or(0, |range| range.start);
        let end_byte = bit_sources
            .get(end.saturating_sub(1))
            .map_or(start_byte, |range| range.end);
        feet.push(ScannedFoot {
            foot: foot.foot.clone(),
            foot_name: foot.foot_name.clone(),
            variation: foot.variation.clone(),
            pattern: foot.pattern.clone(),
            text_range: start_byte..end_byte,
        });
        offset = end;
    }
    PartScan {
        scansion,
        arudi_writing,
        feet,
    }
}

fn evidence(parts: &[Vec<Sounded>]) -> Evidence {
    let sounding = parts
        .iter()
        .flatten()
        .filter(|letter| letter.choices.iter().any(|choice| !choice.bits.is_empty()));
    let (total, unresolved) = sounding.fold((0_usize, 0_usize), |(total, unresolved), letter| {
        let guessed = ["0", "1"].iter().all(|bits| {
            letter
                .choices
                .iter()
                .any(|choice| !choice.repaired && choice.bits == *bits)
        });
        (
            total.saturating_add(1),
            unresolved.saturating_add(usize::from(guessed)),
        )
    });
    if unresolved == 0 {
        Evidence::Diacritics
    } else if unresolved.saturating_mul(4) <= total {
        Evidence::PartialDiacritics
    } else {
        Evidence::LettersOnly
    }
}

pub(crate) fn cheapest_scansion(
    part: &str,
    irregular: &IrregularWords,
    words: &WordTable,
) -> String {
    let mut normalized = normalize_part(part).words;
    words.fill(&mut normalized);
    sound_part(&normalized, irregular)
        .iter()
        .filter_map(|letter| letter.choices.iter().min_by_key(|choice| choice.cost))
        .map(|choice| choice.bits.as_str())
        .collect()
}

pub(crate) struct VerseForms {
    sounded: Vec<Vec<Sounded>>,
    per_part: Vec<HashMap<usize, PartMatch>>,
    pub(crate) evidence: Evidence,
    pub(crate) suspect_marks: Vec<SuspectMark>,
    pub(crate) unscannable: Option<AbstainReason>,
}

impl VerseForms {
    pub(crate) fn part_count(&self) -> usize {
        self.sounded.len()
    }

    pub(crate) fn forms(&self) -> Vec<usize> {
        self.per_part
            .first()
            .map(|matches| matches.keys().copied().collect())
            .unwrap_or_default()
    }

    fn found(&self, form: usize) -> Option<Vec<&PartMatch>> {
        if self.per_part.is_empty() {
            return None;
        }
        self.per_part
            .iter()
            .map(|matches| matches.get(&form))
            .collect()
    }

    fn repaired(&self, found: &[&PartMatch]) -> bool {
        found.iter().zip(&self.sounded).any(|(part, sounded)| {
            chosen(sounded, &part.path)
                .iter()
                .any(|(_, choice)| choice.repaired)
        })
    }

    pub(crate) fn cost(&self, form: usize) -> Option<u16> {
        self.found(form).map(|found| {
            found
                .iter()
                .fold(0_u16, |total, part| total.saturating_add(part.cost))
        })
    }

    fn cheapest(&self) -> Option<u16> {
        self.forms()
            .into_iter()
            .filter_map(|form| self.cost(form))
            .min()
    }

    pub(crate) fn candidate(&self, meters: &Meters, form_id: usize) -> Option<MeterCandidate> {
        let form = meters.form(form_id)?;
        let found = self.found(form_id)?;
        let cost = self.cost(form_id)?;
        let parts = found
            .iter()
            .zip(&self.sounded)
            .map(|(part, sounded)| part_scan(sounded, part))
            .collect();
        Some(MeterCandidate {
            meter: form.meter.clone(),
            shape: form.shape,
            shape_slug: form.shape_slug.clone(),
            match_kind: if self.repaired(&found) {
                MatchKind::Repaired
            } else if cost == 0 {
                MatchKind::Exact
            } else {
                MatchKind::Licensed
            },
            cost,
            margin: 0,
            ambiguous_with: Vec::new(),
            parts,
        })
    }
}

fn starts_with_a_fragment(part: &str) -> bool {
    normalize_part(part)
        .words
        .first()
        .is_some_and(|word| match word.letters.as_slice() {
            [only] => only.base != 'و',
            _ => false,
        })
}

type PartMatches = HashMap<usize, PartMatch>;

#[derive(Clone, Copy)]
enum Break {
    Fragment,
    Moved,
}

const MOVED_BREAK_COST: u16 = 1;

fn split_word_forms(
    meters: &Meters,
    irregular: &IrregularWords,
    words: &WordTable,
    [first, second]: [&str; 2],
    first_kinds: &[PartKind],
    kind: Break,
    reading: Reading,
) -> Option<VerseForms> {
    let head = first.trim_end();
    let tail = second.trim_start();
    let tail_offset = second.len().saturating_sub(tail.len());
    let separator = match kind {
        Break::Fragment => "",
        Break::Moved => " ",
    };
    let tail_start = head.len().saturating_add(separator.len());
    let mut normalized = normalize_part(&format!("{head}{separator}{tail}"));
    words.fill(&mut normalized.words);
    let head_words = normalize_part(head).words.len();
    let last_head_word = head_words.checked_sub(1)?;
    let letters_before = |count: usize| -> usize {
        normalized
            .words
            .iter()
            .take(count)
            .map(|word| word.letters.len())
            .sum()
    };
    let start = letters_before(last_head_word);
    let written_break = letters_before(head_words);
    let end = match kind {
        Break::Fragment => written_break,
        Break::Moved => letters_before(head_words.saturating_add(1)),
    };
    let penalty = match kind {
        Break::Fragment => 0,
        Break::Moved => MOVED_BREAK_COST,
    };
    let mut sounded = sound_as(&normalized.words, irregular, reading);
    let mut best: Option<(u16, usize, PartMatches, PartMatches)> = None;
    for split in (start.saturating_add(1)..end)
        .filter(|split| *split != written_break || matches!(kind, Break::Fragment))
    {
        let (Some(head_letters), Some(tail_letters)) = (sounded.get(..split), sounded.get(split..))
        else {
            continue;
        };
        let mut first_matches = decode_part(head_letters, meters, first_kinds);
        for found in first_matches.values_mut() {
            found.cost = found.cost.saturating_add(penalty);
        }
        let second_matches = decode_part(tail_letters, meters, &[PartKind::Second]);
        let cheapest = first_matches
            .iter()
            .filter_map(|(form, found)| {
                second_matches
                    .get(form)
                    .map(|other| found.cost.saturating_add(other.cost))
            })
            .min();
        if let Some(cost) = cheapest
            && best.as_ref().is_none_or(|(lowest, ..)| cost < *lowest)
        {
            best = Some((cost, split, first_matches, second_matches));
        }
    }
    let (_, split, first_matches, second_matches) = best?;
    let second_letters: Vec<Sounded> = sounded
        .split_off(split)
        .into_iter()
        .map(|mut letter| {
            letter.source = if letter.source.start >= tail_start {
                letter
                    .source
                    .start
                    .saturating_sub(tail_start)
                    .saturating_add(tail_offset)
                    ..letter
                        .source
                        .end
                        .saturating_sub(tail_start)
                        .saturating_add(tail_offset)
            } else {
                0..0
            };
            letter
        })
        .collect();
    for letter in &mut sounded {
        if letter.source.end > head.len() {
            letter.source = head.len()..head.len();
        }
    }
    let parts = vec![sounded, second_letters];
    Some(VerseForms {
        evidence: evidence(&parts),
        sounded: parts,
        per_part: vec![first_matches, second_matches],
        suspect_marks: normalized.suspect_marks,
        unscannable: None,
    })
}

pub(crate) fn verse_forms(
    meters: &Meters,
    irregular: &IrregularWords,
    words: &WordTable,
    verse: &VerseText<'_>,
    reading: Reading,
) -> VerseForms {
    let first_kinds: &[PartKind] = if verse.is_opening {
        &[PartKind::First, PartKind::Second]
    } else {
        &[PartKind::First]
    };
    if let [first, second] = verse.parts
        && starts_with_a_fragment(second)
        && let Some(forms) = split_word_forms(
            meters,
            irregular,
            words,
            [first, second],
            first_kinds,
            Break::Fragment,
            reading,
        )
    {
        return forms;
    }
    let mut suspect_marks = Vec::new();
    let mut sounded = Vec::new();
    for (index, part) in verse.parts.iter().enumerate() {
        let mut normalized = normalize_part(part);
        words.fill(&mut normalized.words);
        suspect_marks.extend(normalized.suspect_marks.into_iter().map(|mut mark| {
            mark.part = index;
            mark
        }));
        sounded.push(sound_as(&normalized.words, irregular, reading));
    }
    let evidence = evidence(&sounded);
    let (per_part, unscannable) = match sounded.as_slice() {
        [single] => (
            vec![decode_part(
                single,
                meters,
                &[PartKind::First, PartKind::Second],
            )],
            None,
        ),
        [first, second] => (
            vec![
                decode_part(first, meters, first_kinds),
                decode_part(second, meters, &[PartKind::Second]),
            ],
            None,
        ),
        [] => (Vec::new(), Some(AbstainReason::TooShort)),
        _ => (Vec::new(), Some(AbstainReason::NoMeterFits)),
    };
    let forms = VerseForms {
        sounded,
        per_part,
        evidence,
        suspect_marks,
        unscannable,
    };
    if let [first, second] = verse.parts
        && forms.cheapest().is_none_or(|cost| cost > COST_BUDGET)
        && let Some(moved) = split_word_forms(
            meters,
            irregular,
            words,
            [first, second],
            first_kinds,
            Break::Moved,
            reading,
        )
        && moved
            .cheapest()
            .is_some_and(|cost| forms.cheapest().is_none_or(|old| cost < old))
    {
        return moved;
    }
    forms
}

pub(crate) fn scan_verse(
    meters: &Meters,
    irregular: &IrregularWords,
    words: &WordTable,
    verse: &VerseText<'_>,
) -> VerseScan {
    scan_verse_as(meters, irregular, words, verse, Reading::Classical)
}

pub(crate) fn scan_verse_as(
    meters: &Meters,
    irregular: &IrregularWords,
    words: &WordTable,
    verse: &VerseText<'_>,
    reading: Reading,
) -> VerseScan {
    let forms = verse_forms(meters, irregular, words, verse, reading);
    let evidence = forms.evidence;
    let suspect_marks = forms.suspect_marks.clone();
    if let Some(reason) = forms.unscannable {
        return VerseScan {
            verdict: Verdict::Abstained(reason),
            evidence,
            candidates: Vec::new(),
            suspect_marks,
        };
    }
    let mut best_by_meter: HashMap<String, MeterCandidate> = HashMap::new();
    for form_id in forms.forms() {
        let Some(candidate) = forms.candidate(meters, form_id) else {
            continue;
        };
        if best_by_meter
            .get(&candidate.meter)
            .is_some_and(|existing| existing.cost <= candidate.cost)
        {
            continue;
        }
        best_by_meter.insert(candidate.meter.clone(), candidate);
    }
    let mut candidates: Vec<MeterCandidate> = best_by_meter.into_values().collect();
    candidates.sort_by(|left, right| {
        left.cost
            .cmp(&right.cost)
            .then_with(|| left.meter.cmp(&right.meter))
    });
    let costs: Vec<u16> = candidates.iter().map(|candidate| candidate.cost).collect();
    for (index, candidate) in candidates.iter_mut().enumerate() {
        candidate.margin = costs
            .get(index.saturating_add(1))
            .map_or(u16::MAX, |next| next.saturating_sub(candidate.cost));
    }
    let top_cost = costs.first().copied();
    let mut tied: Vec<String> = candidates
        .iter()
        .take_while(|candidate| Some(candidate.cost) == top_cost)
        .map(|candidate| candidate.meter.clone())
        .collect();
    let preferred = meters.preferred_on_tie(&tied);
    if let Some(winner) = &preferred
        && let Some(position) = candidates
            .iter()
            .position(|candidate| &candidate.meter == winner)
    {
        let chosen = candidates.remove(position);
        candidates.insert(0, chosen);
    }
    tied.retain(|meter| candidates.first().is_none_or(|top| &top.meter != meter));
    let after_tie = candidates
        .iter()
        .find(|candidate| Some(candidate.cost) != top_cost)
        .map(|candidate| candidate.cost);
    if let Some(top) = candidates.first_mut() {
        top.ambiguous_with.clone_from(&tied);
        top.margin = after_tie.map_or(u16::MAX, |next| next.saturating_sub(top.cost));
    }
    candidates.truncate(MAX_CANDIDATES);
    let verdict = match candidates.first() {
        _ if evidence == Evidence::LettersOnly => {
            Verdict::Abstained(AbstainReason::NeedsDiacritics)
        }
        None => Verdict::Abstained(AbstainReason::NoMeterFits),
        Some(top) if top.cost > COST_BUDGET => Verdict::Abstained(AbstainReason::NoMeterFits),
        Some(_) if !tied.is_empty() && preferred.is_none() => Verdict::Ambiguous,
        Some(top) if top.margin < DETECT_MARGIN => Verdict::Abstained(AbstainReason::TooClose),
        Some(_) => Verdict::Detected,
    };
    VerseScan {
        verdict,
        evidence,
        candidates,
        suspect_marks,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scan(parts: &[&str]) -> VerseScan {
        let meters = Meters::load().unwrap();
        let irregular = IrregularWords::load().unwrap();
        scan_verse(
            &meters,
            &irregular,
            &WordTable::default(),
            &VerseText {
                parts,
                is_opening: false,
            },
        )
    }

    #[test]
    fn a_tie_between_kamil_with_idmar_and_rajaz_goes_to_rajaz_and_names_kamil() {
        let found = scan(&["مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ", "مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ مُسْتَفْعِلُ"]);
        assert_eq!(found.verdict, Verdict::Detected);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "alrajz");
        assert_eq!(top.ambiguous_with, vec!["alkamil".to_string()]);
    }

    #[test]
    fn one_mutafailun_foot_makes_the_verse_kamil() {
        let found = scan(&["مُتَفَاعِلُنْ مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ", "مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ مُسْتَفْعِلُ"]);
        assert_eq!(found.verdict, Verdict::Detected);
        assert_eq!(found.candidates.first().unwrap().meter, "alkamil");
    }

    #[test]
    fn the_cheapest_reading_of_a_part_is_its_scansion_without_a_meter() {
        let irregular = IrregularWords::load().unwrap();
        assert_eq!(
            cheapest_scansion("كَتَبَ كَتَبَ", &irregular, &WordTable::default()),
            "1111110"
        );
    }

    #[test]
    fn unmarked_letters_in_a_partly_marked_verse_do_not_use_up_the_cost_budget() {
        let found = scan(&["أمِنْ أمِّ أوفَى دِمنةٌ لَّم تَكَلَّمِ", "بحَومانةِ الدُّرَّاجِ فالمتثلَّمِ؟"]);
        assert_eq!(found.verdict, Verdict::Detected);
        assert_eq!(found.candidates.first().unwrap().meter, "altawil");
    }

    #[test]
    fn a_tawil_verse_may_open_with_kharm() {
        let found = scan(&["إِنْ تَأْخُذوا أَسْماءَ مَوْقِفَ ساعَةٍ", "فَمَأْخَذُ لَيْلى وَهْيَ عَذْراءُ أَعْجَبُ"]);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "altawil");
        let first_foot = top.parts.first().unwrap().feet.first().unwrap();
        assert_eq!(first_foot.variation, "thalm");
    }

    #[test]
    fn a_verse_with_one_wrong_mark_fits_its_meter_as_repaired() {
        let found = scan(&["قِفَا نَبَكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ", "بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ"]);
        assert_eq!(found.verdict, Verdict::Detected);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "altawil");
        assert_eq!(top.match_kind, MatchKind::Repaired);
    }

    #[test]
    fn a_verse_with_correct_marks_is_not_repaired() {
        let found = scan(&["قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ", "بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ"]);
        assert_ne!(
            found.candidates.first().unwrap().match_kind,
            MatchKind::Repaired
        );
    }

    #[test]
    fn a_word_split_across_the_parts_scans_as_one_line() {
        let found = scan(&["يَا حَلِيفَ الكَمَالِ بِالطَّائِرِ المَيْمُو", "نِ مَوْلُودُكَ اسْتَهَلَّ مَصَانَهْ"]);
        assert_eq!(found.verdict, Verdict::Detected);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "alkhafif");
        assert_eq!(
            top.parts
                .last()
                .unwrap()
                .feet
                .first()
                .unwrap()
                .text_range
                .start,
            0
        );
    }

    #[test]
    fn a_verse_whose_written_break_falls_after_the_metrical_break_scans_with_the_break_moved_inside_the_word()
     {
        let found = scan(&["يُصَانُ حِمَاهُ بِالاِجْلاَلِ", "لاَ بِالسُّمْرِ وَالقُضْبِ"]);
        assert_eq!(found.verdict, Verdict::Detected);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "alwafir");
        assert_eq!(top.shape, Shape::Majzu);
    }

    #[test]
    fn a_verse_whose_written_break_falls_before_the_metrical_break_scans_with_the_break_moved_inside_the_word()
     {
        let found = scan(&["يُصَانُ حِمَاهُ بِالاِجْ", "لاَلِ لاَ بِالسُّمْرِ وَالقُضْبِ"]);
        assert_eq!(found.verdict, Verdict::Detected);
        assert_eq!(found.candidates.first().unwrap().meter, "alwafir");
    }

    #[test]
    fn a_verse_that_no_meter_fits_abstains() {
        let found = scan(&["كَتَبَ كَتَبَ كَتَبَ كَتَبَ", "كَتَبَ كَتَبَ كَتَبَ كَتَبَ"]);
        assert_eq!(
            found.verdict,
            Verdict::Abstained(AbstainReason::NoMeterFits)
        );
    }

    #[test]
    fn a_verse_without_marks_abstains_until_the_word_table_exists() {
        let found = scan(&["قفا نبك من ذكرى حبيب ومنزل", "بسقط اللوى بين الدخول فحومل"]);
        assert_eq!(
            found.verdict,
            Verdict::Abstained(AbstainReason::NeedsDiacritics)
        );
    }

    #[test]
    fn each_foot_points_at_its_letters_in_the_part() {
        let part = "قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ";
        let found = scan(&[part, "فَعُولُنْ مَفَاعِيلُنْ فَعُولُنْ مَفَاعِلُ"]);
        let feet = &found
            .candidates
            .first()
            .unwrap()
            .parts
            .first()
            .unwrap()
            .feet;
        let texts: Vec<&str> = feet
            .iter()
            .map(|foot| part.get(foot.text_range.clone()).unwrap())
            .collect();
        assert_eq!(texts, vec!["قِفَا نَبْ", "كِ مِنْ ذِكْرَى", "حَبِيبٍ", "وَمَنْزِلِ"]);
    }
}
