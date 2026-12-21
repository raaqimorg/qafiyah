use crate::scan::Verdict;

const BAND_A_FIT_PERCENT: usize = 90;
const BAND_B_FIT_PERCENT: usize = 80;
const MIN_SCANNED: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, serde::Serialize)]
pub enum Band {
    A,
    B,
    C,
    D,
}

impl Band {
    pub const ALL: [Self; 4] = [Self::A, Self::B, Self::C, Self::D];

    pub fn letter(self) -> &'static str {
        match self {
            Self::A => "A",
            Self::B => "B",
            Self::C => "C",
            Self::D => "D",
        }
    }
}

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
}
