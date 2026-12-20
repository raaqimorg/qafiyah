use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::process::ExitCode;

use qafiyah_prosody::{Prosody, Verdict};

#[derive(serde::Deserialize)]
struct PoemLine {
    slug: String,
    meter: String,
    verses: Vec<Vec<String>>,
}

#[derive(Default)]
struct Tally {
    poems: usize,
    detected_correct: usize,
    detected_wrong: usize,
    ambiguous: usize,
    abstained: usize,
}

impl Tally {
    fn add(&mut self, other: &Self) {
        self.poems = self.poems.saturating_add(other.poems);
        self.detected_correct = self.detected_correct.saturating_add(other.detected_correct);
        self.detected_wrong = self.detected_wrong.saturating_add(other.detected_wrong);
        self.ambiguous = self.ambiguous.saturating_add(other.ambiguous);
        self.abstained = self.abstained.saturating_add(other.abstained);
    }
}

struct Options {
    out: PathBuf,
}

fn options() -> Result<Options, String> {
    let mut out = None;
    let mut arguments = std::env::args().skip(1);
    while let Some(argument) = arguments.next() {
        match argument.as_str() {
            "--out" => out = arguments.next().map(PathBuf::from),
            other => return Err(format!("unknown argument {other}")),
        }
    }
    Ok(Options {
        out: out.ok_or("--out <dir> is required")?,
    })
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let options = options()?;
    let mut prosody = Prosody::new()?;
    let lines: Vec<String> = io::stdin().lock().lines().collect::<Result<_, _>>()?;
    let poems: Vec<PoemLine> = lines
        .iter()
        .map(|line| serde_json::from_str(line))
        .collect::<Result<_, _>>()?;
    drop(lines);
    for poem in &poems {
        for part in poem.verses.iter().flatten() {
            prosody.learn_part(part);
        }
    }
    fs::create_dir_all(&options.out)?;
    let mut per_meter: BTreeMap<String, Tally> = BTreeMap::new();
    let mut skipped: BTreeMap<String, usize> = BTreeMap::new();
    let mut disagreements =
        String::from("slug\tlabel\tdetected\tfit\tscore\tmargin\tfirst_verse\n");
    let mut abstentions =
        String::from("slug\tlabel\tverdict\tevidence\tbest\tfit\tscansion\tfirst_verse\n");
    let mut deviating = String::from("slug\tlabel\tmeter\tverdict\tposition\tscansion\tverse\n");
    for poem in &poems {
        let Some(label) = prosody.family_of(&poem.meter).map(str::to_string) else {
            let count = skipped.entry(poem.meter.clone()).or_default();
            *count = count.saturating_add(1);
            continue;
        };
        let verses: Vec<Vec<&str>> = poem
            .verses
            .iter()
            .map(|verse| verse.iter().map(String::as_str).collect())
            .collect();
        let verse_slices: Vec<&[&str]> = verses.iter().map(Vec::as_slice).collect();
        let scan = prosody.scan_poem(&verse_slices);
        let tally = per_meter.entry(label.clone()).or_default();
        tally.poems = tally.poems.saturating_add(1);
        let top = scan.candidates.first();
        let fit = top.map_or_else(String::new, |candidate| {
            format!(
                "{}/{}",
                candidate.fitting_verse_count, candidate.scanned_verse_count
            )
        });
        let first = poem
            .verses
            .first()
            .map(|verse| verse.join(" * "))
            .unwrap_or_default();
        match scan.verdict {
            Verdict::Detected if top.is_some_and(|candidate| candidate.meter == label) => {
                tally.detected_correct = tally.detected_correct.saturating_add(1);
            }
            Verdict::Detected => {
                tally.detected_wrong = tally.detected_wrong.saturating_add(1);
                if let Some(candidate) = top {
                    writeln!(
                        disagreements,
                        "{}\t{label}\t{}\t{fit}\t{}\t{}\t{first}",
                        poem.slug, candidate.meter, candidate.score, candidate.margin,
                    )?;
                }
            }
            Verdict::Ambiguous => tally.ambiguous = tally.ambiguous.saturating_add(1),
            Verdict::Abstained(_) => tally.abstained = tally.abstained.saturating_add(1),
        }
        if !matches!(scan.verdict, Verdict::Detected) {
            let scansion = verses
                .first()
                .map(|parts| {
                    parts
                        .iter()
                        .map(|part| prosody.cheapest_scansion(part))
                        .collect::<Vec<_>>()
                        .join(" * ")
                })
                .unwrap_or_default();
            writeln!(
                abstentions,
                "{}\t{label}\t{:?}\t{:?}\t{}\t{fit}\t{scansion}\t{first}",
                poem.slug,
                scan.verdict,
                scan.evidence,
                top.map_or("-", |candidate| candidate.meter.as_str()),
            )?;
        }
        for position in &scan.deviating_positions {
            if let Some(verse) = poem.verses.get(*position) {
                let scansion = verse
                    .iter()
                    .map(|part| prosody.cheapest_scansion(part))
                    .collect::<Vec<_>>()
                    .join(" * ");
                writeln!(
                    deviating,
                    "{}\t{label}\t{}\t{:?}\t{position}\t{scansion}\t{}",
                    poem.slug,
                    top.map_or("-", |candidate| candidate.meter.as_str()),
                    scan.verdict,
                    verse.join(" * ")
                )?;
            }
        }
    }
    let mut summary = String::from(
        "# Poem report\n\n| Label | Poems | Detected, same | Detected, other | Ambiguous | Abstained |\n| --- | --- | --- | --- | --- | --- |\n",
    );
    let mut total = Tally::default();
    for (meter, tally) in &per_meter {
        total.add(tally);
        writeln!(
            summary,
            "| {meter} | {} | {} | {} | {} | {} |",
            tally.poems,
            tally.detected_correct,
            tally.detected_wrong,
            tally.ambiguous,
            tally.abstained
        )?;
    }
    writeln!(
        summary,
        "| all | {} | {} | {} | {} | {} |\n",
        total.poems, total.detected_correct, total.detected_wrong, total.ambiguous, total.abstained
    )?;
    for (meter, count) in &skipped {
        writeln!(summary, "- Skipped, label not scanned: {meter} ({count})")?;
    }
    fs::write(options.out.join("summary.md"), &summary)?;
    fs::write(options.out.join("disagreements.tsv"), disagreements)?;
    fs::write(options.out.join("abstentions.tsv"), abstentions)?;
    fs::write(options.out.join("deviating.tsv"), deviating)?;
    io::stdout().lock().write_all(summary.as_bytes())?;
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            let _ignored = writeln!(io::stderr().lock(), "prosody-eval: {error}");
            ExitCode::FAILURE
        }
    }
}
