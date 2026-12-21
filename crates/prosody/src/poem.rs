use std::collections::HashMap;

use crate::arudi::IrregularWords;
use crate::meters::{Meters, Shape};
use crate::scan::{
    AbstainReason, COST_BUDGET, DETECT_MARGIN, Evidence, Reading, Verdict, VerseForms, VerseScan,
    VerseText, scan_verse_as, verse_forms,
};
use crate::words::WordTable;

const VERSE_COST_CAP: u32 = 8;
const MIN_MARKED_VERSES: usize = 3;

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct PoemCandidate {
    pub meter: String,
    pub shape: Shape,
    pub shape_slug: Option<String>,
    pub fitting_verse_count: usize,
    pub scanned_verse_count: usize,
    pub score: u32,
    pub margin: u32,
    pub ambiguous_with: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct PoemScan {
    pub verdict: Verdict,
    pub evidence: Evidence,
    pub candidates: Vec<PoemCandidate>,
    pub deviating_positions: Vec<usize>,
    pub verses: Vec<VerseScan>,
}

struct Scored {
    form: usize,
    candidate: PoemCandidate,
}

fn poem_evidence(forms: &[VerseForms]) -> Evidence {
    if forms
        .iter()
        .all(|verse| verse.evidence == Evidence::LettersOnly)
    {
        Evidence::LettersOnly
    } else if forms
        .iter()
        .all(|verse| verse.evidence == Evidence::Diacritics)
    {
        Evidence::Diacritics
    } else {
        Evidence::PartialDiacritics
    }
}

fn fits(cost: Option<u16>) -> bool {
    cost.is_some_and(|cost| cost <= COST_BUDGET)
}

fn score_forms(meters: &Meters, forms: &[VerseForms], reading: Reading) -> Vec<Scored> {
    let scanned: Vec<&VerseForms> = forms
        .iter()
        .filter(|verse| {
            verse.unscannable.is_none()
                && (reading == Reading::Dialect || verse.evidence != Evidence::LettersOnly)
        })
        .collect();
    let mut form_ids: Vec<usize> = scanned.iter().flat_map(|verse| verse.forms()).collect();
    form_ids.sort_unstable();
    form_ids.dedup();
    let single_part_verses = scanned
        .iter()
        .filter(|verse| verse.part_count() == 1)
        .count();
    let mostly_single_part = single_part_verses.saturating_mul(2) > scanned.len();
    let mut best_by_meter: HashMap<String, Scored> = HashMap::new();
    for form_id in form_ids {
        let Some(form) = meters.form(form_id) else {
            continue;
        };
        let costs: Vec<Option<u16>> = scanned.iter().map(|verse| verse.cost(form_id)).collect();
        let score = costs.iter().fold(0_u32, |total, cost| {
            total.saturating_add(
                cost.map_or(VERSE_COST_CAP, |cost| u32::from(cost).min(VERSE_COST_CAP)),
            )
        });
        let candidate = PoemCandidate {
            meter: form.meter.clone(),
            shape: form.shape,
            shape_slug: form.shape_slug.clone(),
            fitting_verse_count: costs.iter().filter(|cost| fits(**cost)).count(),
            scanned_verse_count: scanned.len(),
            score,
            margin: 0,
            ambiguous_with: Vec::new(),
        };
        let takes_mashtur_on_a_tie = mostly_single_part && candidate.shape == Shape::Mashtur;
        if best_by_meter.get(&candidate.meter).is_some_and(|existing| {
            existing.candidate.score < score
                || (existing.candidate.score == score && !takes_mashtur_on_a_tie)
        }) {
            continue;
        }
        best_by_meter.insert(
            candidate.meter.clone(),
            Scored {
                form: form_id,
                candidate,
            },
        );
    }
    let mut scored: Vec<Scored> = best_by_meter.into_values().collect();
    scored.sort_by(|left, right| {
        left.candidate
            .score
            .cmp(&right.candidate.score)
            .then_with(|| left.candidate.meter.cmp(&right.candidate.meter))
    });
    scored
}

fn enough_verses_fit(candidate: &PoemCandidate) -> bool {
    candidate.fitting_verse_count > 0
        && candidate.fitting_verse_count.saturating_mul(4)
            >= candidate.scanned_verse_count.saturating_mul(3)
}

fn rescan_under(meters: &Meters, verse: &VerseForms, form: usize) -> VerseScan {
    let candidate = verse.candidate(meters, form);
    let verdict = if fits(candidate.as_ref().map(|candidate| candidate.cost)) {
        Verdict::Detected
    } else {
        Verdict::Abstained(AbstainReason::NoMeterFits)
    };
    VerseScan {
        verdict,
        evidence: verse.evidence,
        candidates: candidate.into_iter().collect(),
        suspect_marks: verse.suspect_marks.clone(),
    }
}

pub(crate) fn scan_poem(
    meters: &Meters,
    irregular: &IrregularWords,
    words: &WordTable,
    verses: &[&[&str]],
    reading: Reading,
) -> PoemScan {
    let texts: Vec<VerseText<'_>> = verses
        .iter()
        .enumerate()
        .map(|(index, parts)| VerseText {
            parts,
            is_opening: index == 0,
        })
        .collect();
    let forms: Vec<VerseForms> = texts
        .iter()
        .map(|text| verse_forms(meters, irregular, words, text, reading))
        .collect();
    let evidence = poem_evidence(&forms);
    let mut scored = score_forms(meters, &forms, reading);
    let top_score = scored.first().map(|top| top.candidate.score);
    let mut tied: Vec<String> = scored
        .iter()
        .take_while(|entry| Some(entry.candidate.score) == top_score)
        .map(|entry| entry.candidate.meter.clone())
        .collect();
    let preferred = meters.preferred_on_tie(&tied);
    if let Some(winner) = &preferred
        && let Some(position) = scored
            .iter()
            .position(|entry| &entry.candidate.meter == winner)
    {
        let chosen = scored.remove(position);
        scored.insert(0, chosen);
    }
    tied.retain(|meter| {
        scored
            .first()
            .is_none_or(|top| &top.candidate.meter != meter)
    });
    let scores: Vec<u32> = scored.iter().map(|entry| entry.candidate.score).collect();
    for (index, entry) in scored.iter_mut().enumerate() {
        entry.candidate.margin = scores
            .get(index.saturating_add(1))
            .map_or(u32::MAX, |next| next.saturating_sub(entry.candidate.score));
    }
    let after_tie = scores
        .iter()
        .copied()
        .find(|score| Some(*score) != top_score);
    if let Some(top) = scored.first_mut() {
        top.candidate.ambiguous_with.clone_from(&tied);
        top.candidate.margin =
            after_tie.map_or(u32::MAX, |next| next.saturating_sub(top.candidate.score));
    }
    let marked_verses = forms
        .iter()
        .filter(|verse| verse.evidence != Evidence::LettersOnly)
        .count();
    let verdict = match scored.first() {
        _ if reading == Reading::Classical
            && marked_verses < MIN_MARKED_VERSES.min(forms.len()) =>
        {
            Verdict::Abstained(AbstainReason::NeedsDiacritics)
        }
        _ if forms.iter().all(|verse| verse.unscannable.is_some()) => {
            Verdict::Abstained(AbstainReason::TooShort)
        }
        None => Verdict::Abstained(AbstainReason::NoMeterFits),
        Some(top) if !enough_verses_fit(&top.candidate) => {
            Verdict::Abstained(AbstainReason::NoMeterFits)
        }
        Some(_) if !tied.is_empty() && preferred.is_none() => Verdict::Ambiguous,
        Some(top) if top.candidate.margin < u32::from(DETECT_MARGIN) => {
            Verdict::Abstained(AbstainReason::TooClose)
        }
        Some(_) => Verdict::Detected,
    };
    let winner = scored
        .first()
        .filter(|_| verdict != Verdict::Abstained(AbstainReason::NeedsDiacritics))
        .map(|top| top.form);
    let (verse_scans, deviating_positions) = match winner {
        Some(form) => {
            let scans: Vec<VerseScan> = forms
                .iter()
                .map(|verse| rescan_under(meters, verse, form))
                .collect();
            let deviating = scans
                .iter()
                .enumerate()
                .filter(|(_, scan)| scan.verdict != Verdict::Detected)
                .map(|(index, _)| index)
                .collect();
            (scans, deviating)
        }
        None => (
            texts
                .iter()
                .map(|text| scan_verse_as(meters, irregular, words, text, reading))
                .collect(),
            Vec::new(),
        ),
    };
    let candidates = scored.into_iter().map(|entry| entry.candidate).collect();
    PoemScan {
        verdict,
        evidence,
        candidates,
        deviating_positions,
        verses: verse_scans,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MUALLAQA: [[&str; 2]; 4] = [
        ["قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ", "بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ"],
        ["فَتُوضِحَ فَالمِقْرَاةِ لَمْ يَعْفُ رَسْمُهَا", "لِمَا نَسَجَتْهَا مِنْ جَنُوبٍ وَشَمْأَلِ"],
        ["تَرَى بَعَرَ الأَرْآمِ فِي عَرَصَاتِهَا", "وَقِيعَانِهَا كَأَنَّهُ حَبُّ فُلْفُلِ"],
        ["وُقُوفًا بِهَا صَحْبِي عَلَيَّ مَطِيَّهُمْ", "يَقُولُونَ لَا تَهْلِكْ أَسًى وَتَجَمَّلِ"],
    ];
    const NOT_A_VERSE: [&str; 2] = ["كَتَبَ كَتَبَ كَتَبَ كَتَبَ", "كَتَبَ كَتَبَ كَتَبَ كَتَبَ"];
    const RAJAZ: [&str; 2] = ["مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ", "مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ مُسْتَفْعِلُ"];
    const KAMIL: [&str; 2] = ["مُتَفَاعِلُنْ مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ", "مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ مُسْتَفْعِلُ"];

    fn scan(verses: &[&[&str]]) -> PoemScan {
        let meters = Meters::load().unwrap();
        let irregular = IrregularWords::load().unwrap();
        scan_poem(
            &meters,
            &irregular,
            &WordTable::default(),
            verses,
            Reading::Classical,
        )
    }

    fn scan_nabati(verses: &[&[&str]]) -> PoemScan {
        let meters = Meters::load_nabati().unwrap();
        let irregular = IrregularWords::load().unwrap();
        scan_poem(
            &meters,
            &irregular,
            &WordTable::default(),
            verses,
            Reading::Dialect,
        )
    }

    #[test]
    fn a_nabati_poem_on_template_66_is_almashub() {
        let verse: &[&str] = &["مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ فَاعِلَاتُنْ", "مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ فَاعِلَاتْ"];
        let found = scan_nabati(&[verse, verse, verse]);
        assert_eq!(found.verdict, Verdict::Detected);
        assert_eq!(found.candidates.first().unwrap().meter, "almashub");
    }

    #[test]
    fn the_opening_of_the_muallaqa_is_tawil() {
        let verses: Vec<&[&str]> = MUALLAQA.iter().map(<[&str; 2]>::as_slice).collect();
        let found = scan(&verses);
        assert_eq!(found.verdict, Verdict::Detected);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "altawil");
        assert_eq!(top.fitting_verse_count, 4);
    }

    #[test]
    fn a_verse_that_fits_nothing_is_listed_as_deviating() {
        let mut verses: Vec<&[&str]> = MUALLAQA.iter().map(<[&str; 2]>::as_slice).collect();
        verses.push(&NOT_A_VERSE);
        let found = scan(&verses);
        assert_eq!(found.verdict, Verdict::Detected);
        assert_eq!(found.deviating_positions, vec![4]);
        assert_eq!(found.verses.len(), 5);
    }

    #[test]
    fn an_abstained_poem_still_lists_the_verses_that_break_its_best_meter() {
        let verses: Vec<&[&str]> = vec![
            MUALLAQA[0].as_slice(),
            MUALLAQA[1].as_slice(),
            &NOT_A_VERSE,
            &NOT_A_VERSE,
        ];
        let found = scan(&verses);
        assert_eq!(
            found.verdict,
            Verdict::Abstained(AbstainReason::NoMeterFits)
        );
        assert_eq!(found.candidates.first().unwrap().meter, "altawil");
        assert_eq!(found.deviating_positions, vec![2, 3]);
    }

    #[test]
    fn verses_without_marks_do_not_count_toward_the_fit() {
        let bare: [&str; 2] = ["قفا نبك من ذكرى حبيب ومنزل", "بسقط اللوى بين الدخول فحومل"];
        let verses: Vec<&[&str]> = vec![
            MUALLAQA[0].as_slice(),
            MUALLAQA[1].as_slice(),
            MUALLAQA[2].as_slice(),
            &bare,
        ];
        let found = scan(&verses);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "altawil");
        assert_eq!(top.scanned_verse_count, 3);
    }

    #[test]
    fn a_long_poem_with_fewer_than_three_marked_verses_needs_diacritics() {
        let bare: [&str; 2] = ["قفا نبك من ذكرى حبيب ومنزل", "بسقط اللوى بين الدخول فحومل"];
        let verses: Vec<&[&str]> =
            vec![MUALLAQA[0].as_slice(), MUALLAQA[1].as_slice(), &bare, &bare];
        let found = scan(&verses);
        assert_eq!(
            found.verdict,
            Verdict::Abstained(AbstainReason::NeedsDiacritics)
        );
    }

    #[test]
    fn a_poem_of_single_part_lines_takes_the_mashtur_shape() {
        let line: [&str; 1] = ["لَمَّا رَآنِي أرْعَشَتْ أَطْرَافِي"];
        let found = scan(&[&line, &line, &line]);
        let top = found.candidates.first().unwrap();
        assert_eq!(top.meter, "alrajz");
        assert_eq!(top.shape, Shape::Mashtur);
    }

    #[test]
    fn one_verse_with_mutafailun_makes_the_whole_poem_kamil() {
        let found = scan(&[&RAJAZ, &RAJAZ, &KAMIL, &RAJAZ]);
        assert_eq!(found.verdict, Verdict::Detected);
        assert_eq!(found.candidates.first().unwrap().meter, "alkamil");
    }

    #[test]
    fn a_poem_without_a_mutafailun_foot_is_rajaz() {
        let found = scan(&[&RAJAZ, &RAJAZ, &RAJAZ]);
        assert_eq!(found.candidates.first().unwrap().meter, "alrajz");
        assert_eq!(
            found.candidates.first().unwrap().ambiguous_with,
            vec!["alkamil".to_string()]
        );
    }

    #[test]
    fn a_poem_that_no_meter_fits_abstains() {
        let found = scan(&[&NOT_A_VERSE, &NOT_A_VERSE, &NOT_A_VERSE]);
        assert_eq!(
            found.verdict,
            Verdict::Abstained(AbstainReason::NoMeterFits)
        );
    }
}
