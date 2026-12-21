use qafiyah_prosody::{Prosody, Verdict, VerseText};

const MARKED: [[&str; 2]; 2] = [
    ["قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ", "بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ"],
    ["فَتُوضِحَ فَالمِقْرَاةِ لَمْ يَعْفُ رَسْمُهَا", "لِمَا نَسَجَتْهَا مِنْ جَنُوبٍ وَشَمْأَلِ"],
];

const BARE: [&str; 2] = ["قفا نبك من ذكرى حبيب ومنزل", "بسقط اللوى بين الدخول فحومل"];

fn scan_bare(prosody: &Prosody) -> Option<(Verdict, String)> {
    let scan = prosody.scan_verse(&VerseText {
        parts: &BARE,
        is_opening: true,
    });
    let top = scan.candidates.first()?;
    Some((scan.verdict, top.meter.clone()))
}

#[test]
fn a_bare_verse_needs_diacritics_before_the_engine_learns_any_words() {
    let prosody = Prosody::new().unwrap();
    let scan = prosody.scan_verse(&VerseText {
        parts: &BARE,
        is_opening: true,
    });
    assert_eq!(
        scan.verdict,
        Verdict::Abstained(qafiyah_prosody::AbstainReason::NeedsDiacritics)
    );
}

#[test]
fn a_bare_verse_scans_with_the_marks_learned_from_marked_verses() {
    let mut prosody = Prosody::new().unwrap();
    for _ in 0..3 {
        for verse in &MARKED {
            for part in verse {
                prosody.learn_part(part);
            }
        }
    }
    assert_eq!(
        scan_bare(&prosody),
        Some((Verdict::Detected, "altawil".to_string()))
    );
}
