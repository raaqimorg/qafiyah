use qafiyah_prosody::{Prosody, Verdict, VerseText};

#[derive(serde::Deserialize)]
struct GoldVerse {
    meter: String,
    is_opening: bool,
    parts: Vec<String>,
    scansion: Vec<String>,
}

#[test]
fn every_gold_verse_is_detected_as_its_recorded_meter_and_scansion() {
    let prosody = Prosody::new().unwrap();
    let gold: Vec<GoldVerse> = serde_json::from_str(include_str!("../gold/verses.json")).unwrap();
    let mut failures = Vec::new();
    for verse in &gold {
        let parts: Vec<&str> = verse.parts.iter().map(String::as_str).collect();
        let scan = prosody.scan_verse(&VerseText {
            parts: &parts,
            is_opening: verse.is_opening,
        });
        let top = scan.candidates.first();
        let meter = top.map(|candidate| candidate.meter.as_str());
        let scansion: Vec<&str> = top
            .map(|candidate| {
                candidate
                    .parts
                    .iter()
                    .map(|part| part.scansion.as_str())
                    .collect()
            })
            .unwrap_or_default();
        if scan.verdict != Verdict::Detected
            || meter != Some(verse.meter.as_str())
            || scansion != verse.scansion
        {
            failures.push(format!(
                "{}: verdict {:?}, meter {meter:?}, scansion {scansion:?}",
                verse.meter, scan.verdict
            ));
        }
    }
    assert!(failures.is_empty(), "{failures:#?}");
}
