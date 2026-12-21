use crate::scan::Verdict;

const BAND_A_FIT_PERCENT: usize = 90;
const BAND_B_FIT_PERCENT: usize = 80;
const MIN_SCANNED: usize = 3;
const WIDE_MARGIN: u32 = 10;
const HALF_FIT_PERCENT: usize = 50;
const THIRD_FIT_PERCENT: usize = 33;
const CLEAR_RHYTHM: f64 = 0.1;
const STRONG_RHYTHM: f64 = 0.2;
const POET_RATIO: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, serde::Serialize)]
pub enum Band {
    A,
    B,
    C,
    D,
    E,
}

impl Band {
    pub const ALL: [Self; 5] = [Self::A, Self::B, Self::C, Self::D, Self::E];

    pub fn letter(self) -> &'static str {
        match self {
            Self::A => "A",
            Self::B => "B",
            Self::C => "C",
            Self::D => "D",
            Self::E => "E",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, serde::Serialize)]
pub enum Source {
    Rules,
    Rhythm,
}

impl Source {
    pub fn name(self) -> &'static str {
        match self {
            Self::Rules => "rules",
            Self::Rhythm => "rhythm",
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct RulesOpinion<'a> {
    pub verdict: Verdict,
    pub meter: &'a str,
    pub next: Option<&'a str>,
    pub fitting: usize,
    pub scanned: usize,
    pub margin: u32,
}

#[derive(Debug, Clone, Copy)]
pub struct RhythmOpinion<'a> {
    pub meter: &'a str,
    pub margin: f64,
    pub takes_detected: bool,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct PoetOpinion {
    pub top: usize,
    pub next: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Decision {
    pub meter: String,
    pub band: Band,
    pub source: Source,
    pub rule: &'static str,
}

pub const POET_RULE: &str = "detected, clear vote for the next meter, the poet's meters keep it";

pub fn band(verdict: Verdict, fitting: usize, scanned: usize) -> Band {
    let fits = |percent: usize| fitting.saturating_mul(100) >= scanned.saturating_mul(percent);
    if verdict != Verdict::Detected {
        Band::D
    } else if scanned < MIN_SCANNED {
        Band::C
    } else if fits(BAND_A_FIT_PERCENT) {
        Band::A
    } else if fits(BAND_B_FIT_PERCENT) {
        Band::B
    } else {
        Band::C
    }
}

fn by_rules(rules: &RulesOpinion<'_>, band: Band, rule: &'static str) -> Decision {
    Decision {
        meter: rules.meter.to_string(),
        band,
        source: Source::Rules,
        rule,
    }
}

fn by_rhythm(rhythm: &RhythmOpinion<'_>, band: Band, rule: &'static str) -> Decision {
    Decision {
        meter: rhythm.meter.to_string(),
        band,
        source: Source::Rhythm,
        rule,
    }
}

fn decide_detected(
    rules: &RulesOpinion<'_>,
    rhythm: &RhythmOpinion<'_>,
    poet: PoetOpinion,
) -> Decision {
    let wide = rules.margin > WIDE_MARGIN;
    if rhythm.meter == rules.meter {
        return if wide {
            by_rules(rules, Band::A, "detected, vote agrees, wide margin")
        } else {
            by_rules(rules, Band::B, "detected, vote agrees, narrow margin")
        };
    }
    if rhythm.margin < CLEAR_RHYTHM {
        return if wide {
            by_rules(rules, Band::B, "detected, wide margin, weak vote differs")
        } else {
            by_rules(rules, Band::C, "detected, narrow margin, weak vote differs")
        };
    }
    if rules.next != Some(rhythm.meter) {
        return by_rules(rules, Band::C, "detected, clear vote for a third meter");
    }
    if poet.top >= poet.next.max(1).saturating_mul(POET_RATIO) {
        return by_rules(rules, Band::C, POET_RULE);
    }
    if rhythm.takes_detected && rhythm.margin >= STRONG_RHYTHM {
        by_rhythm(
            rhythm,
            Band::D,
            "detected, strong vote for the next meter takes it",
        )
    } else {
        by_rules(rules, Band::D, "detected, clear vote for the next meter")
    }
}

fn decide_undetected(rules: &RulesOpinion<'_>, rhythm: &RhythmOpinion<'_>) -> Decision {
    let fits =
        |percent: usize| rules.fitting.saturating_mul(100) >= rules.scanned.saturating_mul(percent);
    let strong = rhythm.margin >= STRONG_RHYTHM;
    let clear = rhythm.margin >= CLEAR_RHYTHM;
    if rhythm.meter == rules.meter {
        return if fits(HALF_FIT_PERCENT) {
            by_rules(rules, Band::B, "not detected, half fit, vote agrees")
        } else if fits(THIRD_FIT_PERCENT) {
            by_rules(rules, Band::C, "not detected, a third fit, vote agrees")
        } else if strong {
            by_rules(
                rules,
                Band::C,
                "not detected, under a third fit, strong vote agrees",
            )
        } else {
            by_rules(
                rules,
                Band::D,
                "not detected, under a third fit, weak vote agrees",
            )
        };
    }
    if clear && rules.next == Some(rhythm.meter) {
        return if strong {
            by_rhythm(
                rhythm,
                Band::C,
                "not detected, strong vote for the next meter takes it",
            )
        } else {
            by_rhythm(
                rhythm,
                Band::D,
                "not detected, clear vote for the next meter takes it",
            )
        };
    }
    if fits(THIRD_FIT_PERCENT) {
        return by_rules(
            rules,
            Band::D,
            "not detected, a third fit, vote differs, rules stay",
        );
    }
    if clear {
        by_rhythm(
            rhythm,
            Band::D,
            "not detected, under a third fit, clear vote takes it",
        )
    } else {
        by_rules(
            rules,
            Band::E,
            "not detected, under a third fit, weak vote differs",
        )
    }
}

pub fn decide(
    rules: Option<&RulesOpinion<'_>>,
    rhythm: Option<&RhythmOpinion<'_>>,
    poet: PoetOpinion,
) -> Option<Decision> {
    match (rules, rhythm) {
        (None, None) => None,
        (None, Some(rhythm)) if rhythm.margin >= CLEAR_RHYTHM => Some(by_rhythm(
            rhythm,
            Band::D,
            "no meter from the rules, clear vote alone",
        )),
        (None, Some(rhythm)) => Some(by_rhythm(
            rhythm,
            Band::E,
            "no meter from the rules, weak vote alone",
        )),
        (Some(rules), None) => Some(by_rules(
            rules,
            band(rules.verdict, rules.fitting, rules.scanned),
            "rules alone, by fit",
        )),
        (Some(rules), Some(rhythm)) if rules.verdict == Verdict::Detected => {
            Some(decide_detected(rules, rhythm, poet))
        }
        (Some(rules), Some(rhythm)) => Some(decide_undetected(rules, rhythm)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scan::AbstainReason;

    #[test]
    fn a_detected_poem_with_nine_in_ten_verses_fitting_is_band_a() {
        assert_eq!(band(Verdict::Detected, 9, 10), Band::A);
    }

    #[test]
    fn a_detected_poem_with_eight_in_ten_verses_fitting_is_band_b() {
        assert_eq!(band(Verdict::Detected, 8, 10), Band::B);
        assert_eq!(band(Verdict::Detected, 89, 100), Band::B);
    }

    #[test]
    fn a_detected_poem_with_fewer_than_eight_in_ten_verses_fitting_is_band_c() {
        assert_eq!(band(Verdict::Detected, 79, 100), Band::C);
        assert_eq!(band(Verdict::Detected, 3, 4), Band::C);
    }

    #[test]
    fn a_detected_poem_with_fewer_than_three_scanned_verses_is_band_c() {
        assert_eq!(band(Verdict::Detected, 2, 2), Band::C);
    }

    #[test]
    fn a_poem_that_is_not_detected_is_band_d() {
        assert_eq!(band(Verdict::Ambiguous, 10, 10), Band::D);
        assert_eq!(
            band(Verdict::Abstained(AbstainReason::TooClose), 10, 10),
            Band::D
        );
        assert_eq!(
            band(Verdict::Abstained(AbstainReason::NoMeterFits), 5, 10),
            Band::D
        );
    }

    const NO_FIT: Verdict = Verdict::Abstained(AbstainReason::NoMeterFits);

    fn rules(verdict: Verdict, fitting: usize, margin: u32) -> RulesOpinion<'static> {
        RulesOpinion {
            verdict,
            meter: "altawil",
            next: Some("alkamil"),
            fitting,
            scanned: 10,
            margin,
        }
    }

    fn rhythm(meter: &'static str, margin: f64) -> RhythmOpinion<'static> {
        RhythmOpinion {
            meter,
            margin,
            takes_detected: true,
        }
    }

    #[test]
    fn a_strong_vote_that_may_not_take_a_detected_poem_leaves_it_with_the_rules_in_band_d() {
        let vote = RhythmOpinion {
            meter: "alkamil",
            margin: 0.5,
            takes_detected: false,
        };
        let decision = decide(
            Some(&rules(Verdict::Detected, 9, 4)),
            Some(&vote),
            PoetOpinion::default(),
        );
        assert_eq!(
            decision.map(|decision| (decision.meter, decision.band, decision.source)),
            Some(("altawil".to_string(), Band::D, Source::Rules))
        );
    }

    fn decided(
        rules: Option<RulesOpinion<'static>>,
        rhythm: Option<RhythmOpinion<'static>>,
        poet: PoetOpinion,
    ) -> (String, Band, Source) {
        let decision = decide(rules.as_ref(), rhythm.as_ref(), poet).unwrap();
        (decision.meter, decision.band, decision.source)
    }

    fn meter(slug: &str, band: Band, source: Source) -> (String, Band, Source) {
        (slug.to_string(), band, source)
    }

    #[test]
    fn a_detected_meter_that_the_rhythm_vote_agrees_with_by_a_wide_margin_is_band_a() {
        let found = decided(
            Some(rules(Verdict::Detected, 8, 40)),
            Some(rhythm("altawil", 0.05)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("altawil", Band::A, Source::Rules));
    }

    #[test]
    fn a_detected_meter_with_a_narrow_margin_that_the_rhythm_vote_agrees_with_is_band_b() {
        let found = decided(
            Some(rules(Verdict::Detected, 10, 10)),
            Some(rhythm("altawil", 0.3)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("altawil", Band::B, Source::Rules));
    }

    #[test]
    fn a_detected_meter_against_a_weak_rhythm_vote_is_band_b_or_c_by_its_margin() {
        let wide = decided(
            Some(rules(Verdict::Detected, 10, 40)),
            Some(rhythm("alkamil", 0.05)),
            PoetOpinion::default(),
        );
        assert_eq!(wide, meter("altawil", Band::B, Source::Rules));
        let narrow = decided(
            Some(rules(Verdict::Detected, 10, 8)),
            Some(rhythm("alkamil", 0.05)),
            PoetOpinion::default(),
        );
        assert_eq!(narrow, meter("altawil", Band::C, Source::Rules));
    }

    #[test]
    fn a_detected_meter_against_a_clear_rhythm_vote_for_a_third_meter_is_band_c() {
        let found = decided(
            Some(rules(Verdict::Detected, 10, 40)),
            Some(rhythm("albasit", 0.3)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("altawil", Band::C, Source::Rules));
    }

    #[test]
    fn a_strong_rhythm_vote_for_the_next_meter_takes_a_detected_poem_in_band_d() {
        let found = decided(
            Some(rules(Verdict::Detected, 10, 40)),
            Some(rhythm("alkamil", 0.3)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("alkamil", Band::D, Source::Rhythm));
    }

    #[test]
    fn a_clear_rhythm_vote_for_the_next_meter_leaves_a_detected_poem_in_band_d() {
        let found = decided(
            Some(rules(Verdict::Detected, 10, 40)),
            Some(rhythm("alkamil", 0.15)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("altawil", Band::D, Source::Rules));
    }

    #[test]
    fn the_poet_keeps_a_detected_meter_in_band_c_against_a_rhythm_vote_for_the_next_meter() {
        let decision = decide(
            Some(&rules(Verdict::Detected, 10, 40)),
            Some(&rhythm("alkamil", 0.3)),
            PoetOpinion { top: 6, next: 2 },
        )
        .unwrap();
        assert_eq!(decision.meter, "altawil");
        assert_eq!(decision.band, Band::C);
        assert_eq!(decision.rule, POET_RULE);
    }

    #[test]
    fn a_poet_with_too_few_poems_on_the_detected_meter_settles_nothing() {
        let decision = decide(
            Some(&rules(Verdict::Detected, 10, 40)),
            Some(&rhythm("alkamil", 0.3)),
            PoetOpinion { top: 5, next: 2 },
        )
        .unwrap();
        assert_eq!(decision.meter, "alkamil");
        assert_ne!(decision.rule, POET_RULE);
    }

    #[test]
    fn a_poem_that_is_not_detected_and_fits_half_its_verses_is_band_b_when_the_rhythm_agrees() {
        let found = decided(
            Some(rules(NO_FIT, 5, 40)),
            Some(rhythm("altawil", 0.05)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("altawil", Band::B, Source::Rules));
    }

    #[test]
    fn a_poem_that_fits_under_half_its_verses_is_band_c_when_the_rhythm_agrees() {
        let third = decided(
            Some(rules(NO_FIT, 4, 40)),
            Some(rhythm("altawil", 0.05)),
            PoetOpinion::default(),
        );
        assert_eq!(third, meter("altawil", Band::C, Source::Rules));
        let strong = decided(
            Some(rules(NO_FIT, 1, 40)),
            Some(rhythm("altawil", 0.3)),
            PoetOpinion::default(),
        );
        assert_eq!(strong, meter("altawil", Band::C, Source::Rules));
        let weak = decided(
            Some(rules(NO_FIT, 1, 40)),
            Some(rhythm("altawil", 0.05)),
            PoetOpinion::default(),
        );
        assert_eq!(weak, meter("altawil", Band::D, Source::Rules));
    }

    #[test]
    fn a_strong_rhythm_vote_for_the_next_meter_takes_a_poem_that_is_not_detected_in_band_c() {
        let found = decided(
            Some(rules(NO_FIT, 6, 3)),
            Some(rhythm("alkamil", 0.3)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("alkamil", Band::C, Source::Rhythm));
    }

    #[test]
    fn a_clear_rhythm_vote_takes_a_poem_that_fits_under_a_third_of_its_verses_in_band_d() {
        let found = decided(
            Some(rules(NO_FIT, 2, 3)),
            Some(rhythm("albasit", 0.15)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("albasit", Band::D, Source::Rhythm));
    }

    #[test]
    fn a_weak_rhythm_vote_against_a_poem_that_fits_under_a_third_of_its_verses_is_band_e() {
        let found = decided(
            Some(rules(NO_FIT, 2, 3)),
            Some(rhythm("albasit", 0.05)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("altawil", Band::E, Source::Rules));
    }

    #[test]
    fn a_rhythm_vote_for_a_third_meter_does_not_take_a_poem_that_fits_half_its_verses() {
        let found = decided(
            Some(rules(NO_FIT, 5, 3)),
            Some(rhythm("albasit", 0.3)),
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("altawil", Band::D, Source::Rules));
    }

    #[test]
    fn a_poem_with_no_meter_from_the_rules_takes_a_clear_rhythm_vote_in_band_d() {
        let found = decided(None, Some(rhythm("albasit", 0.3)), PoetOpinion::default());
        assert_eq!(found, meter("albasit", Band::D, Source::Rhythm));
    }

    #[test]
    fn a_poem_with_no_meter_from_the_rules_takes_a_weak_rhythm_vote_in_band_e() {
        let found = decided(None, Some(rhythm("albasit", 0.05)), PoetOpinion::default());
        assert_eq!(found, meter("albasit", Band::E, Source::Rhythm));
    }

    #[test]
    fn a_poem_without_a_rhythm_vote_is_banded_by_its_fit() {
        let found = decided(
            Some(rules(Verdict::Detected, 9, 40)),
            None,
            PoetOpinion::default(),
        );
        assert_eq!(found, meter("altawil", Band::A, Source::Rules));
        let low = decided(Some(rules(NO_FIT, 5, 40)), None, PoetOpinion::default());
        assert_eq!(low, meter("altawil", Band::D, Source::Rules));
    }

    #[test]
    fn a_poem_with_no_opinion_at_all_gets_no_decision() {
        assert_eq!(decide(None, None, PoetOpinion::default()), None);
    }
}
