use std::collections::HashMap;

use crate::arudi::{Choice, IrregularWords, Sounded, Spelled, sound_words};
use crate::meters::{FreeMeter, INNER_FOOT, LINE_END_FOOT, Meters, Trie};
use crate::scan::{AbstainReason, DETECT_MARGIN, Verdict};
use crate::text::normalize_part;
use crate::words::WordTable;

const LINE_TADWIR_COST: u32 = 1;
const LINE_RESET_COST: u32 = 4;
const FIT_PERCENT: usize = 75;

const ERAS_BEFORE_FREE_VERSE: [&str; 4] = ["jahili", "islami", "umawi", "abbasi"];

pub fn era_has_free_verse(era: &str) -> bool {
    !ERAS_BEFORE_FREE_VERSE.contains(&era)
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct FreeVerseCandidate {
    pub meter: String,
    pub foot: String,
    pub cost: u32,
    pub fitting_line_count: usize,
    pub scanned_line_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct FreeVerseScan {
    pub verdict: Verdict,
    pub candidates: Vec<FreeVerseCandidate>,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Score {
    cost: u32,
    failed: u32,
}

fn keep_lowest(states: &mut HashMap<u32, Score>, node: u32, score: Score) {
    if states.get(&node).is_none_or(|existing| score < *existing) {
        states.insert(node, score);
    }
}

fn sound_line(line: &str, irregular: &IrregularWords, words: &WordTable) -> Vec<Sounded> {
    let mut normalized = normalize_part(line);
    words.fill(&mut normalized.words);
    let mut sounded = sound_words(&normalized.words, irregular, false);
    if let Some(first) = sounded.first_mut()
        && first.letter == 'ا'
        && let Some(pronounced) = first.choices.first().cloned()
    {
        first.choices.push(Choice {
            bits: String::new(),
            spelled: Spelled::Silent,
            ..pronounced
        });
    }
    if let Some(last) = sounded
        .iter_mut()
        .rev()
        .find(|letter| letter.choices.iter().any(|choice| !choice.bits.is_empty()))
    {
        let mut endings = Vec::new();
        for choice in &last.choices {
            if choice.bits.ends_with('1') {
                let mut lengthened = choice.clone();
                lengthened.bits.push('0');
                lengthened.spelled = Spelled::Lengthened;
                endings.push(lengthened);
                let mut paused = choice.clone();
                paused.bits.pop();
                paused.bits.push('0');
                endings.push(paused);
            }
        }
        last.choices.extend(endings);
    }
    sounded
}

fn advance(trie: &Trie, start: u32, bits: &str) -> Vec<(u32, u32)> {
    let mut states = vec![(start, 0_u32)];
    for bit in bits.chars() {
        let mut next = Vec::new();
        for (node, cost) in states {
            let Some(stepped) = trie.step(node, bit) else {
                continue;
            };
            next.push((stepped, cost));
            for accept in trie
                .accepts(stepped)
                .iter()
                .filter(|accept| accept.form == INNER_FOOT)
            {
                next.push((Trie::ROOT, cost.saturating_add(u32::from(accept.cost))));
            }
        }
        states = next;
    }
    states
}

fn decode(trie: &Trie, lines: &[Vec<Sounded>]) -> Score {
    let mut states: HashMap<u32, Score> = HashMap::from([(Trie::ROOT, Score::default())]);
    for line in lines {
        let before = states.values().min().copied().unwrap_or_default();
        let mut current = states;
        for (index, letter) in line.iter().enumerate() {
            let mut next: HashMap<u32, Score> = HashMap::new();
            for (&node, &score) in &current {
                for choice in &letter.choices {
                    if index == 0 && node == Trie::ROOT && choice.bits.is_empty() {
                        continue;
                    }
                    for (reached, added) in advance(trie, node, &choice.bits) {
                        let cost = score
                            .cost
                            .saturating_add(u32::from(choice.cost))
                            .saturating_add(added);
                        keep_lowest(&mut next, reached, Score { cost, ..score });
                    }
                }
            }
            current = next;
        }
        let mut ended: HashMap<u32, Score> = HashMap::new();
        for (&node, &score) in &current {
            if node == Trie::ROOT {
                keep_lowest(&mut ended, Trie::ROOT, score);
                continue;
            }
            for accept in trie
                .accepts(node)
                .iter()
                .filter(|accept| accept.form == LINE_END_FOOT)
            {
                let cost = score.cost.saturating_add(u32::from(accept.cost));
                keep_lowest(&mut ended, Trie::ROOT, Score { cost, ..score });
            }
            let cost = score.cost.saturating_add(LINE_TADWIR_COST);
            keep_lowest(&mut ended, node, Score { cost, ..score });
        }
        keep_lowest(
            &mut ended,
            Trie::ROOT,
            Score {
                cost: before.cost.saturating_add(LINE_RESET_COST),
                failed: before.failed.saturating_add(1),
            },
        );
        states = ended;
    }
    states.get(&Trie::ROOT).copied().unwrap_or_default()
}

fn candidate(meter: &FreeMeter, lines: &[Vec<Sounded>]) -> FreeVerseCandidate {
    let score = decode(&meter.trie, lines);
    let failed = usize::try_from(score.failed).unwrap_or(usize::MAX);
    FreeVerseCandidate {
        meter: meter.meter.clone(),
        foot: meter.foot.clone(),
        cost: score.cost,
        fitting_line_count: lines.len().saturating_sub(failed),
        scanned_line_count: lines.len(),
    }
}

fn rank(candidate: &FreeVerseCandidate) -> (u32, usize) {
    (
        candidate.cost,
        candidate
            .scanned_line_count
            .saturating_sub(candidate.fitting_line_count),
    )
}

pub(crate) fn scan_free_verse(
    meters: &Meters,
    irregular: &IrregularWords,
    words: &WordTable,
    lines: &[&str],
) -> FreeVerseScan {
    let sounded: Vec<Vec<Sounded>> = lines
        .iter()
        .map(|line| sound_line(line, irregular, words))
        .filter(|line| {
            line.iter()
                .any(|letter| letter.choices.iter().any(|choice| !choice.bits.is_empty()))
        })
        .collect();
    let mut candidates: Vec<FreeVerseCandidate> = meters
        .free_verse()
        .iter()
        .map(|meter| candidate(meter, &sounded))
        .collect();
    candidates.sort_by_key(rank);
    let top_rank = candidates.first().map(rank);
    let tied: Vec<String> = candidates
        .iter()
        .filter(|candidate| Some(rank(candidate)) == top_rank)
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
    let next = candidates
        .iter()
        .find(|candidate| Some(rank(candidate)) != top_rank)
        .map(rank);
    let verdict = match (candidates.first(), top_rank) {
        _ if sounded.is_empty() => Verdict::Abstained(AbstainReason::TooShort),
        (Some(top), Some(_))
            if top.fitting_line_count.saturating_mul(100)
                < top.scanned_line_count.saturating_mul(FIT_PERCENT) =>
        {
            Verdict::Abstained(AbstainReason::NoMeterFits)
        }
        (Some(_), Some(_)) if tied.len() > 1 && preferred.is_none() => Verdict::Ambiguous,
        (Some(_), Some((cost, _)))
            if next.is_some_and(|(next_cost, _)| {
                next_cost.saturating_sub(cost) < u32::from(DETECT_MARGIN)
            }) =>
        {
            Verdict::Abstained(AbstainReason::TooClose)
        }
        (Some(_), Some(_)) => Verdict::Detected,
        _ => Verdict::Abstained(AbstainReason::NoMeterFits),
    };
    FreeVerseScan {
        verdict,
        candidates,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scan(lines: &[&str]) -> FreeVerseScan {
        scan_free_verse(
            &Meters::load().unwrap(),
            &IrregularWords::load().unwrap(),
            &WordTable::default(),
            lines,
        )
    }

    #[test]
    fn a_free_verse_poem_of_mutafailun_feet_is_kamil() {
        let found = scan(&[
            "وَهَوى الظَّلامْ",
            "وَعَلَتْ مَآذِنَ قَرْيَتي",
            "سُحُبُ الغَمامْ",
            "وَعَلى مَشارِفِ قَرْيَتي",
        ]);
        assert_eq!(found.verdict, Verdict::Detected);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "alkamil");
        assert_eq!(top.fitting_line_count, 4);
    }

    #[test]
    fn a_foot_cut_by_the_end_of_a_line_continues_on_the_next_line() {
        let found = scan(&["سَأَمْضِي إِلَى البَحْرِ", "دُنْيَا يُنَادِي"]);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "almutakarib");
        assert_eq!(top.fitting_line_count, 2);
    }

    #[test]
    fn a_hamzat_al_wasl_that_starts_a_line_drops_when_the_foot_runs_on_from_the_line_before() {
        let found = scan(&["فَفِي الأَرْبَعِينَ تَشِيخُ اليَدَانِ", "اللَّتَانِ تَقُولانِ كُلَّ الكَلامْ"]);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "almutakarib");
        assert_eq!(top.fitting_line_count, 2);
    }

    #[test]
    fn a_hamzat_al_wasl_that_starts_the_poem_is_pronounced() {
        let found = scan(&["اللَّتَانِ تَقُولانِ كُلَّ الكَلامْ"]);
        assert_ne!(found.candidates.first().unwrap().meter, "almutakarib");
    }

    #[test]
    fn lines_that_no_foot_fits_abstain() {
        let found = scan(&["كَتَبَ كَتَبَ كَتَبَ كَتَبَ", "كَتَبَ كَتَبَ كَتَبَ", "كَتَبَ كَتَبَ"]);
        assert_eq!(
            found.verdict,
            Verdict::Abstained(AbstainReason::NoMeterFits)
        );
    }

    #[test]
    fn the_abbasid_era_and_the_eras_before_it_have_no_free_verse() {
        for era in ["jahili", "islami", "umawi", "abbasi"] {
            assert!(!era_has_free_verse(era), "{era}");
        }
        assert!(era_has_free_verse("hadith"));
        assert!(era_has_free_verse("ghayrmaruf"));
    }
}
