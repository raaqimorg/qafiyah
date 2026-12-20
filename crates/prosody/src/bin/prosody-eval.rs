use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::process::ExitCode;

use qafiyah_prosody::{Prosody, Verdict, VerseText};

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
    let prosody = Prosody::new()?;
    fs::create_dir_all(&options.out)?;
    let mut per_meter: BTreeMap<String, Tally> = BTreeMap::new();
    let mut skipped: BTreeMap<String, usize> = BTreeMap::new();
    let mut disagreements = String::from("slug\tlabel\tdetected\tcost\tmargin\tverse\n");
    let mut abstentions =
        String::from("slug\tlabel\tverdict\tevidence\tbest\tcost\tscansion\tverse\n");
    for line in io::stdin().lock().lines() {
        let poem: PoemLine = serde_json::from_str(&line?)?;
        let Some(label) = prosody.family_of(&poem.meter).map(str::to_string) else {
            let count = skipped.entry(poem.meter).or_default();
            *count = count.saturating_add(1);
            continue;
        };
        let Some(first) = poem.verses.first() else {
            continue;
        };
        let parts: Vec<&str> = first.iter().map(String::as_str).collect();
        let scan = prosody.scan_verse(&VerseText {
            parts: &parts,
            is_opening: true,
        });
        let tally = per_meter.entry(label.clone()).or_default();
        tally.poems = tally.poems.saturating_add(1);
        let top = scan.candidates.first();
        match scan.verdict {
            Verdict::Detected if top.is_some_and(|candidate| candidate.meter == label) => {
                tally.detected_correct = tally.detected_correct.saturating_add(1);
            }
            Verdict::Detected => {
                tally.detected_wrong = tally.detected_wrong.saturating_add(1);
                if let Some(candidate) = top {
                    writeln!(
                        disagreements,
                        "{}\t{label}\t{}\t{}\t{}\t{}",
                        poem.slug,
                        candidate.meter,
                        candidate.cost,
                        candidate.margin,
                        first.join(" * ")
                    )?;
                }
            }
            Verdict::Ambiguous => tally.ambiguous = tally.ambiguous.saturating_add(1),
            Verdict::Abstained(_) => tally.abstained = tally.abstained.saturating_add(1),
        }
        if !matches!(scan.verdict, Verdict::Detected) {
            writeln!(
                abstentions,
                "{}\t{label}\t{:?}\t{:?}\t{}\t{}\t{}\t{}",
                poem.slug,
                scan.verdict,
                scan.evidence,
                top.map_or("-", |candidate| candidate.meter.as_str()),
                top.map_or(0, |candidate| candidate.cost),
                parts
                    .iter()
                    .map(|part| prosody.cheapest_scansion(part))
                    .collect::<Vec<_>>()
                    .join(" * "),
                first.join(" * ")
            )?;
        }
    }
    let mut summary = String::from(
        "# First-verse report\n\n| Label | Poems | Detected, same | Detected, other | Ambiguous | Abstained |\n| --- | --- | --- | --- | --- | --- |\n",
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
