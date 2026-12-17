const LOW_BITS: u8 = 0x7f;
const MORE: u8 = 0x80;

fn push_number(out: &mut Vec<u8>, mut value: u64) {
    loop {
        let low = u8::try_from(value & u64::from(LOW_BITS)).unwrap_or(0);
        value >>= 7;
        if value == 0 {
            out.push(low);
            return;
        }
        out.push(low | MORE);
    }
}

fn read_number(bytes: &[u8], at: &mut usize) -> Option<u64> {
    let mut value = 0_u64;
    let mut shift = 0_u32;
    loop {
        let byte = *bytes.get(*at)?;
        *at = at.saturating_add(1);
        value |= u64::from(byte & LOW_BITS).checked_shl(shift)?;
        if byte & MORE == 0 {
            return Some(value);
        }
        shift = shift.saturating_add(7);
    }
}

pub(crate) fn encode(spans: &[(usize, usize)]) -> Vec<u8> {
    let mut out = Vec::with_capacity(spans.len().saturating_mul(2));
    let mut previous_end = 0_usize;
    for (start, end) in spans {
        push_number(
            &mut out,
            u64::try_from(start.saturating_sub(previous_end)).unwrap_or(0),
        );
        push_number(
            &mut out,
            u64::try_from(end.saturating_sub(*start)).unwrap_or(0),
        );
        previous_end = *end;
    }
    out
}

pub fn decode(bytes: &[u8]) -> Vec<(usize, usize)> {
    let mut spans = Vec::new();
    let mut at = 0_usize;
    let mut previous_end = 0_usize;
    while at < bytes.len() {
        let (Some(gap), Some(length)) = (read_number(bytes, &mut at), read_number(bytes, &mut at))
        else {
            break;
        };
        let start = previous_end.saturating_add(usize::try_from(gap).unwrap_or(0));
        let end = start.saturating_add(usize::try_from(length).unwrap_or(0));
        spans.push((start, end));
        previous_end = end;
    }
    spans
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spans_survive_a_round_trip_through_bytes() {
        let spans = vec![(0, 6), (7, 300), (301, 302), (100_000, 100_400)];
        assert_eq!(decode(&encode(&spans)), spans);
        assert!(decode(&[]).is_empty());
    }

    #[test]
    fn a_short_gap_and_a_short_word_take_two_bytes() {
        assert_eq!(encode(&[(1, 9), (10, 20)]).len(), 4);
    }
}

#[cfg(test)]
mod position_tests {
    use crate::analysis::{Analysis, Analyzer};
    use crate::dictionary::NoDictionary;

    #[test]
    fn each_token_position_points_at_its_own_span() {
        let analysis = Analysis::load().expect("analysis");
        let text = "رأيت من الشاعر في الدار قصيدة";
        let stemmed = analysis.analyze(Analyzer::Stemmed, text, &NoDictionary);
        assert!(
            stemmed.iter().all(|token| token.position != 1),
            "{stemmed:?}"
        );
        for analyzer in [Analyzer::Normalized, Analyzer::Stemmed, Analyzer::HamzaKept] {
            let spans = analysis.token_spans(analyzer, text);
            for token in analysis.analyze(analyzer, text, &NoDictionary) {
                let span = spans.get(token.position).copied().expect("a span");
                assert!(
                    span.0 <= token.start_byte && token.end_byte <= span.1,
                    "{analyzer:?} {token:?} {span:?}"
                );
            }
        }
    }
}
