use std::io::{self, BufRead, Write};
use std::path::Path;

use qafiyah_search::{Analysis, Analyzer, Dictionary};

fn main() -> Result<(), String> {
    let mut arguments = std::env::args().skip(1);
    let words = arguments
        .next()
        .ok_or("usage: analysis_parity <words.tsv>")?;
    let dictionary = Path::new(env!("CARGO_MANIFEST_DIR")).join("../elasticsearch/hunspell/ar");
    let stems = Dictionary::open(&dictionary, 4, 2_000_000)?;
    let analysis = Analysis::load()?;
    let file = std::fs::File::open(&words).map_err(|error| format!("{words}: {error}"))?;
    let (mut same, mut total) = (0_u64, 0_u64);
    let mut differing = Vec::new();
    for line in io::BufReader::new(file).lines() {
        let line = line.map_err(|error| error.to_string())?;
        let Some((word, expected)) = line.split_once('\t') else {
            continue;
        };
        let ours: Vec<String> = analysis
            .analyze(Analyzer::Stemmed, word, &stems)
            .into_iter()
            .map(|token| token.text)
            .collect();
        total = total.saturating_add(1);
        if ours.join("|") == expected {
            same = same.saturating_add(1);
        } else if differing.len() < 50 {
            differing.push(format!("{word}\tes={expected}\tours={}", ours.join("|")));
        }
    }
    let mut out = io::stdout().lock();
    let share = if total == 0 {
        1.0
    } else {
        f64::from(u32::try_from(same).unwrap_or(u32::MAX))
            / f64::from(u32::try_from(total).unwrap_or(u32::MAX))
    };
    writeln!(out, "{same} of {total} words agree ({:.4})", share)
        .map_err(|error| error.to_string())?;
    for line in differing {
        writeln!(out, "{line}").map_err(|error| error.to_string())?;
    }
    Ok(())
}
