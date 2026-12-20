use qafiyah_prosody::{Prosody, Shape, Verdict, VerseText};

fn top(first: &str, second: &str) -> Option<(Verdict, String, Shape)> {
    let prosody = Prosody::new().ok()?;
    let scan = prosody.scan_verse(&VerseText {
        parts: &[first, second],
        is_opening: false,
    });
    let top = scan.candidates.first()?;
    Some((scan.verdict, top.meter.clone(), top.shape))
}

fn detected(meter: &str, shape: Shape) -> Option<(Verdict, String, Shape)> {
    Some((Verdict::Detected, meter.to_string(), shape))
}

#[test]
fn majzu_kamil_with_tarfil_in_the_last_foot_is_detected() {
    assert_eq!(
        top("مُتَفَاعِلُنْ مُتَفَاعِلُنْ", "مُتَفَاعِلُنْ مُتَفَاعِلَاتُنْ"),
        detected("alkamil", Shape::Majzu)
    );
}

#[test]
fn ahadh_kamil_ends_both_parts_in_failun() {
    assert_eq!(
        top("مُتَفَاعِلُنْ مُتَفَاعِلُنْ فَعِلُنْ", "مُتَفَاعِلُنْ مُتَفَاعِلُنْ فَعِلُنْ"),
        detected("alkamil", Shape::Ahadh)
    );
}

#[test]
fn the_opening_of_a_real_ahadh_kamil_poem_is_detected() {
    assert_eq!(
        top("بانَ الخَليطُ وَرُفِّعَ الخِرقُ", "فَفُؤادُهُ في الحَيِّ مُعتَلِقُ"),
        detected("alkamil", Shape::Ahadh)
    );
}

#[test]
fn majzu_basit_has_three_feet_in_each_part() {
    assert_eq!(
        top("مُسْتَفْعِلُنْ فَاعِلُنْ مُسْتَفْعِلُنْ", "مُسْتَفْعِلُنْ فَاعِلُنْ مُسْتَفْعِلُنْ"),
        detected("albasit", Shape::Majzu)
    );
}

#[test]
fn mukhalla_basit_ends_both_parts_in_faulun() {
    assert_eq!(
        top("مُسْتَفْعِلُنْ فَاعِلُنْ فَعُولُنْ", "مُسْتَفْعِلُنْ فَاعِلُنْ فَعُولُنْ"),
        detected("albasit", Shape::Mukhalla)
    );
}

#[test]
fn majzu_wafir_has_two_feet_in_each_part() {
    assert_eq!(
        top("مُفَاعَلَتُنْ مُفَاعَلَتُنْ", "مُفَاعَلَتُنْ مُفَاعَلَتُنْ"),
        detected("alwafir", Shape::Majzu)
    );
}

#[test]
fn majzu_wafir_with_asb_in_every_foot_is_hazaj() {
    assert_eq!(
        top("مَفَاعِيلُنْ مَفَاعِيلُنْ", "مَفَاعِيلُنْ مَفَاعِيلُنْ"),
        detected("alhazaj", Shape::Full)
    );
}

#[test]
fn majzu_rajaz_has_two_feet_in_each_part() {
    assert_eq!(
        top("مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ", "مُسْتَفْعِلُنْ مُسْتَفْعِلُنْ"),
        detected("alrajz", Shape::Majzu)
    );
}

#[test]
fn majzu_ramal_may_end_in_tasbigh() {
    assert_eq!(
        top("فَاعِلَاتُنْ فَاعِلَاتُنْ", "فَاعِلَاتُنْ فَاعِلَاتَانْ"),
        detected("alramal", Shape::Majzu)
    );
}

#[test]
fn majzu_khafif_has_two_feet_in_each_part() {
    assert_eq!(
        top("فَاعِلَاتُنْ مُسْتَفْعِلُنْ", "فَاعِلَاتُنْ مُسْتَفْعِلُنْ"),
        detected("alkhafif", Shape::Majzu)
    );
}

#[test]
fn majzu_mutakarib_ends_both_parts_in_hadhf() {
    assert_eq!(
        top("فَعُولُنْ فَعُولُنْ فَعُو", "فَعُولُنْ فَعُولُنْ فَعُو"),
        detected("almutakarib", Shape::Majzu)
    );
}

#[test]
fn majzu_mutadarak_has_three_feet_in_each_part() {
    assert_eq!(
        top("فَاعِلُنْ فَاعِلُنْ فَاعِلُنْ", "فَاعِلُنْ فَاعِلُنْ فَاعِلُنْ"),
        detected("almutadarak", Shape::Majzu)
    );
}

#[test]
fn two_mashtur_rajaz_lines_in_one_verse_both_end_in_qat() {
    assert_eq!(
        top("هاجِرَتِي يا بِنْتَ آلِ سَعْدِ", "أَإِنْ حَلَبْتِ لِقْحَةً لِلْوَرْدِ"),
        detected("alrajz", Shape::Mashtur)
    );
}

#[test]
fn a_mashtur_line_ending_in_mafulun_is_rajaz_and_names_mashtur_sarie() {
    let prosody = Prosody::new().unwrap();
    let scan = prosody.scan_verse(&VerseText {
        parts: &["لَمَّا رَآنِي أرْعَشَتْ أَطْرَافِي"],
        is_opening: false,
    });
    let top = scan.candidates.first().unwrap();
    assert_eq!(top.meter, "alrajz");
    assert!(top.ambiguous_with.contains(&"alsarie".to_string()));
}
