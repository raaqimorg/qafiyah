use qafiyah_prosody::{Prosody, Verdict};

#[derive(serde::Deserialize)]
struct SamplePoem {
    slug: String,
    label: String,
    verses: Vec<Vec<String>>,
    expected_verdict: String,
    expected_meter: Option<String>,
}

fn verdict_name(verdict: Verdict) -> String {
    match verdict {
        Verdict::Detected => String::from("detected"),
        Verdict::Ambiguous => String::from("ambiguous"),
        Verdict::Abstained(reason) => format!("abstained {reason:?}"),
    }
}

#[test]
fn every_sample_poem_keeps_its_reviewed_verdict() {
    let poems: Vec<SamplePoem> =
        serde_json::from_str(include_str!("fixtures/sample-poems.json")).unwrap();
    let mut prosody = Prosody::new().unwrap();
    for part in poems.iter().flat_map(|poem| poem.verses.iter().flatten()) {
        prosody.learn_part(part);
    }
    let mut changes = Vec::new();
    for poem in &poems {
        let verses: Vec<Vec<&str>> = poem
            .verses
            .iter()
            .map(|verse| verse.iter().map(String::as_str).collect())
            .collect();
        let slices: Vec<&[&str]> = verses.iter().map(Vec::as_slice).collect();
        let scan = prosody.scan_poem(&slices);
        let verdict = verdict_name(scan.verdict);
        let meter = scan
            .candidates
            .first()
            .filter(|_| scan.verdict == Verdict::Detected)
            .map(|candidate| candidate.meter.clone());
        if verdict != poem.expected_verdict || meter != poem.expected_meter {
            changes.push(format!(
                "{} (label {}): {verdict} {meter:?}, expected {} {:?}",
                poem.slug, poem.label, poem.expected_verdict, poem.expected_meter
            ));
        }
    }
    assert!(changes.is_empty(), "{changes:#?}");
}
