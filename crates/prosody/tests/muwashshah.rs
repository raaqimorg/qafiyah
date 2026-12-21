use qafiyah_prosody::Prosody;

#[test]
fn a_muwashshah_lists_each_meter_with_the_lines_it_fits() {
    let prosody = Prosody::new().unwrap();
    let verses: [&[&str]; 3] = [
        &["لَا يَسْلَمُ الشَّرَفُ الرَّفِيعُ مِنَ الأَذَى", "حَتَّى يُرَاقَ عَلَى جَوَانِبِهِ الدَّمُ"],
        &["مُتَفَاعِلُنْ مُتَفَاعِلُنْ مُتَفَاعِلُنْ"],
        &["فَعُولُنْ مَفَاعِيلُنْ فَعُولُنْ مَفَاعِلُنْ"],
    ];
    let scan = prosody.scan_muwashshah(&verses);
    assert_eq!(scan.lines.len(), 4);
    assert_eq!(
        scan.meters,
        vec![(String::from("alkamil"), 3), (String::from("altawil"), 1)]
    );
}
