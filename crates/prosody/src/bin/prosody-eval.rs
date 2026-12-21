use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::PathBuf;
use std::process::ExitCode;

use qafiyah_prosody::{PoemCandidate, PoemScan, Prosody, Verdict};

const UNKNOWN_LABEL: &str = "ghayrmaruf";
const MIN_SCANNED_VERSES: usize = 3;
const PROPOSAL_FIT_PERCENT: usize = 90;

#[derive(serde::Deserialize)]
struct PoemLine {
    slug: String,
    meter: String,
    #[serde(default)]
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

#[derive(Default)]
struct Review {
    fix_list: String,
    needs_review: String,
    proposals: String,
    shapes: String,
    fix_count: usize,
    review_count: usize,
    proposal_count: usize,
    shape_count: usize,
    unknown_count: usize,
}

fn strip_marks(text: &str) -> String {
    text.chars()
        .filter(|character| {
            !('\u{064B}'..='\u{0652}').contains(character) && *character != '\u{0670}'
        })
        .collect()
}

fn table_slug(candidate: &PoemCandidate) -> String {
    candidate
        .shape_slug
        .clone()
        .unwrap_or_else(|| candidate.meter.clone())
}

fn fit_text(candidate: &PoemCandidate) -> String {
    format!(
        "{}/{}",
        candidate.fitting_verse_count, candidate.scanned_verse_count
    )
}

fn failed_rule(
    prosody: &Prosody,
    poem: &PoemLine,
    scan: &PoemScan,
    label: Option<&str>,
) -> Option<&'static str> {
    let top = scan.candidates.first()?;
    if scan.verdict != Verdict::Detected {
        return Some("not detected");
    }
    if top.scanned_verse_count < MIN_SCANNED_VERSES {
        return Some("fewer than 3 verses scanned");
    }
    if top.fitting_verse_count.saturating_mul(10) < top.scanned_verse_count.saturating_mul(9) {
        return Some("fewer than 90% of verses fit");
    }
    if let Some(label) = label {
        let label_fit = scan
            .candidates
            .iter()
            .find(|candidate| candidate.meter == label)
            .map_or(0, |candidate| candidate.fitting_verse_count);
        if label_fit.saturating_mul(4) > top.scanned_verse_count {
            return Some("more than 25% of verses fit the label");
        }
    }
    let stripped: Vec<Vec<String>> = poem
        .verses
        .iter()
        .map(|verse| verse.iter().map(|part| strip_marks(part)).collect())
        .collect();
    let stripped_parts: Vec<Vec<&str>> = stripped
        .iter()
        .map(|verse| verse.iter().map(String::as_str).collect())
        .collect();
    let stripped_slices: Vec<&[&str]> = stripped_parts.iter().map(Vec::as_slice).collect();
    let stripped_scan = prosody.scan_poem(&stripped_slices);
    let agrees = stripped_scan.verdict == Verdict::Detected
        && stripped_scan
            .candidates
            .first()
            .is_some_and(|candidate| candidate.meter == top.meter);
    (!agrees).then_some("the scan without marks disagrees")
}

struct Options {
    out: PathBuf,
    input: Option<PathBuf>,
    free_verse: bool,
    nabati: bool,
    muwashshah: bool,
    learn: Vec<PathBuf>,
}

fn options() -> Result<Options, String> {
    let mut out = None;
    let mut input = None;
    let mut free_verse = false;
    let mut nabati = false;
    let mut muwashshah = false;
    let mut learn = Vec::new();
    let mut arguments = std::env::args().skip(1);
    while let Some(argument) = arguments.next() {
        match argument.as_str() {
            "--out" => out = arguments.next().map(PathBuf::from),
            "--input" => input = arguments.next().map(PathBuf::from),
            "--free-verse" => free_verse = true,
            "--nabati" => nabati = true,
            "--muwashshah" => muwashshah = true,
            "--learn" => learn.push(PathBuf::from(
                arguments.next().ok_or("--learn needs a file")?,
            )),
            other => return Err(format!("unknown argument {other}")),
        }
    }
    Ok(Options {
        out: out.ok_or("--out <dir> is required")?,
        input,
        free_verse,
        nabati,
        muwashshah,
        learn,
    })
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let options = options()?;
    let mut prosody = Prosody::new()?;
    let lines: Vec<String> = match &options.input {
        Some(path) => io::BufReader::new(fs::File::open(path)?)
            .lines()
            .collect::<Result<_, _>>()?,
        None => io::stdin().lock().lines().collect::<Result<_, _>>()?,
    };
    let poems: Vec<PoemLine> = lines
        .iter()
        .map(|line| serde_json::from_str(line))
        .collect::<Result<_, _>>()?;
    drop(lines);
    for path in &options.learn {
        for line in io::BufReader::new(fs::File::open(path)?).lines() {
            let poem: PoemLine = serde_json::from_str(&line?)?;
            for part in poem.verses.iter().flatten() {
                prosody.learn_part(part);
            }
        }
    }
    for poem in &poems {
        for part in poem
            .verses
            .iter()
            .flatten()
            .flat_map(|part| part.split('*'))
        {
            prosody.learn_part(part);
        }
    }
    fs::create_dir_all(&options.out)?;
    if options.free_verse {
        return free_verse_report(&prosody, &poems, &options.out);
    }
    if options.nabati {
        return nabati_report(&prosody, &poems, &options.out);
    }
    if options.muwashshah {
        return muwashshah_report(&prosody, &poems, &options.out);
    }
    let mut per_meter: BTreeMap<String, Tally> = BTreeMap::new();
    let mut skipped: BTreeMap<String, usize> = BTreeMap::new();
    let mut disagreements =
        String::from("slug\tlabel\tdetected\tfit\tscore\tmargin\tfirst_verse\n");
    let mut abstentions =
        String::from("slug\tlabel\tverdict\tevidence\tbest\tfit\tscansion\tfirst_verse\n");
    let mut deviating = String::from("slug\tlabel\tmeter\tverdict\tposition\tscansion\tverse\n");
    let mut review = Review {
        fix_list: String::from("slug\tlabel\tproposed\tfit\tlabel_fit\tfirst_verse\n"),
        needs_review: String::from("slug\tlabel\tdetected\tfit\treason\tfirst_verse\n"),
        proposals: String::from("slug\tproposed\tfit\tfirst_verse\n"),
        shapes: String::from("slug\tlabel\tproposed\tfit\tfirst_verse\n"),
        ..Review::default()
    };
    for poem in &poems {
        if poem.meter == UNKNOWN_LABEL {
            review.unknown_count = review.unknown_count.saturating_add(1);
            let verses: Vec<Vec<&str>> = poem
                .verses
                .iter()
                .map(|verse| verse.iter().map(String::as_str).collect())
                .collect();
            let verse_slices: Vec<&[&str]> = verses.iter().map(Vec::as_slice).collect();
            let scan = prosody.scan_poem(&verse_slices);
            if let Some(top) = scan.candidates.first()
                && failed_rule(&prosody, poem, &scan, None).is_none()
            {
                review.proposal_count = review.proposal_count.saturating_add(1);
                writeln!(
                    review.proposals,
                    "{}\t{}\t{}\t{}",
                    poem.slug,
                    table_slug(top),
                    fit_text(top),
                    poem.verses
                        .first()
                        .map(|verse| verse.join(" * "))
                        .unwrap_or_default()
                )?;
            }
            continue;
        }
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
        let fit = top.map_or_else(String::new, fit_text);
        let first = poem
            .verses
            .first()
            .map(|verse| verse.join(" * "))
            .unwrap_or_default();
        match scan.verdict {
            Verdict::Detected if top.is_some_and(|candidate| candidate.meter == label) => {
                tally.detected_correct = tally.detected_correct.saturating_add(1);
                if let Some(candidate) = top
                    && table_slug(candidate) != poem.meter
                    && prosody.produces(&poem.meter)
                    && failed_rule(&prosody, poem, &scan, None).is_none()
                {
                    review.shape_count = review.shape_count.saturating_add(1);
                    writeln!(
                        review.shapes,
                        "{}\t{}\t{}\t{}\t{first}",
                        poem.slug,
                        poem.meter,
                        table_slug(candidate),
                        fit_text(candidate)
                    )?;
                }
            }
            Verdict::Detected => {
                if let Some(candidate) = top {
                    match failed_rule(&prosody, poem, &scan, Some(&label)) {
                        None => {
                            review.fix_count = review.fix_count.saturating_add(1);
                            let label_fit = scan
                                .candidates
                                .iter()
                                .find(|other| other.meter == label)
                                .map_or(0, |other| other.fitting_verse_count);
                            writeln!(
                                review.fix_list,
                                "{}\t{}\t{}\t{}\t{label_fit}\t{first}",
                                poem.slug,
                                poem.meter,
                                table_slug(candidate),
                                fit_text(candidate)
                            )?;
                        }
                        Some(reason) => {
                            review.review_count = review.review_count.saturating_add(1);
                            writeln!(
                                review.needs_review,
                                "{}\t{}\t{}\t{}\t{reason}\t{first}",
                                poem.slug,
                                poem.meter,
                                table_slug(candidate),
                                fit_text(candidate)
                            )?;
                        }
                    }
                }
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
    writeln!(
        summary,
        "\n## Review\n\n- Fix list: {}\n- Needs review: {}\n- Shape changes: {}\n- Proposals for {} poems with an unknown meter: {}",
        review.fix_count,
        review.review_count,
        review.shape_count,
        review.unknown_count,
        review.proposal_count
    )?;
    fs::write(options.out.join("summary.md"), &summary)?;
    fs::write(options.out.join("disagreements.tsv"), disagreements)?;
    fs::write(options.out.join("abstentions.tsv"), abstentions)?;
    fs::write(options.out.join("deviating.tsv"), deviating)?;
    fs::write(options.out.join("fix-list.tsv"), &review.fix_list)?;
    fs::write(options.out.join("needs-review.tsv"), &review.needs_review)?;
    fs::write(options.out.join("proposals.tsv"), &review.proposals)?;
    fs::write(options.out.join("shapes.tsv"), &review.shapes)?;
    io::stdout().lock().write_all(summary.as_bytes())?;
    Ok(())
}

fn free_verse_label<'a>(prosody: &'a Prosody, label: &'a str) -> Option<&'a str> {
    match label {
        "tafilaalkamil" => Some("alkamil"),
        "tafilaalmutaqarib" => Some("almutakarib"),
        "tafilaalrajaz" => Some("alrajz"),
        "tafilaalramal" => Some("alramal"),
        other => prosody.family_of(other),
    }
}

fn free_verse_report(
    prosody: &Prosody,
    poems: &[PoemLine],
    out: &std::path::Path,
) -> Result<(), Box<dyn std::error::Error>> {
    let mut per_meter: BTreeMap<String, Tally> = BTreeMap::new();
    let mut skipped: BTreeMap<String, usize> = BTreeMap::new();
    let mut classical_lines: usize = 0;
    let mut unlabelled: usize = 0;
    let mut disagreements = String::from("slug\tlabel\tdetected\tfit\tcost\tfirst_line\n");
    let mut proposals = String::from("slug\tlabel\tproposed\tfit\tcost\tfirst_line\n");
    let mut proposal_count: usize = 0;
    for poem in poems {
        let lines: Vec<&str> = poem.verses.iter().flatten().map(String::as_str).collect();
        if lines.iter().any(|line| line.contains('*')) {
            classical_lines = classical_lines.saturating_add(1);
            continue;
        }
        let scan = prosody.scan_free_verse(&lines);
        let top = scan
            .candidates
            .first()
            .filter(|_| scan.verdict == Verdict::Detected && lines.len() >= MIN_SCANNED_VERSES);
        let fit = top.map_or_else(String::new, |candidate| {
            format!(
                "{}/{}",
                candidate.fitting_line_count, candidate.scanned_line_count
            )
        });
        let first = lines.first().copied().unwrap_or_default();
        let label = if poem.meter == UNKNOWN_LABEL || poem.meter == "shirtafila" {
            None
        } else {
            free_verse_label(prosody, &poem.meter).filter(|family| {
                scan.candidates
                    .iter()
                    .any(|candidate| candidate.meter == *family)
            })
        };
        let Some(label) = label else {
            if poem.meter == UNKNOWN_LABEL || poem.meter == "shirtafila" {
                unlabelled = unlabelled.saturating_add(1);
                if let Some(candidate) = top.filter(|candidate| {
                    candidate.fitting_line_count.saturating_mul(100)
                        >= candidate
                            .scanned_line_count
                            .saturating_mul(PROPOSAL_FIT_PERCENT)
                }) {
                    proposal_count = proposal_count.saturating_add(1);
                    writeln!(
                        proposals,
                        "{}\t{}\t{}\t{fit}\t{}\t{first}",
                        poem.slug, poem.meter, candidate.meter, candidate.cost
                    )?;
                }
            } else {
                let count = skipped.entry(poem.meter.clone()).or_default();
                *count = count.saturating_add(1);
            }
            continue;
        };
        let tally = per_meter.entry(label.to_string()).or_default();
        tally.poems = tally.poems.saturating_add(1);
        match (top, scan.verdict) {
            (Some(candidate), _) if candidate.meter == label => {
                tally.detected_correct = tally.detected_correct.saturating_add(1);
            }
            (Some(candidate), _) => {
                tally.detected_wrong = tally.detected_wrong.saturating_add(1);
                writeln!(
                    disagreements,
                    "{}\t{label}\t{}\t{fit}\t{}\t{first}",
                    poem.slug, candidate.meter, candidate.cost
                )?;
            }
            (None, Verdict::Ambiguous) => {
                tally.ambiguous = tally.ambiguous.saturating_add(1);
            }
            (None, _) => tally.abstained = tally.abstained.saturating_add(1),
        }
    }
    let mut summary = String::from(
        "# Free verse report\n\n| Label | Poems | Detected, same | Detected, other | Ambiguous | Abstained |\n| --- | --- | --- | --- | --- | --- |\n",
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
        writeln!(
            summary,
            "- Skipped, label has no free verse foot: {meter} ({count})"
        )?;
    }
    writeln!(
        summary,
        "- Skipped, classical verses stored as lines: {classical_lines}\n- Proposals for {unlabelled} poems without a named foot: {proposal_count}"
    )?;
    fs::write(out.join("summary.md"), &summary)?;
    fs::write(out.join("disagreements.tsv"), disagreements)?;
    fs::write(out.join("proposals.tsv"), proposals)?;
    io::stdout().lock().write_all(summary.as_bytes())?;
    Ok(())
}

fn hemistichs(poem: &PoemLine) -> Vec<&str> {
    poem.verses
        .iter()
        .flatten()
        .flat_map(|part| part.split('*'))
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .collect()
}

fn nabati_report(
    prosody: &Prosody,
    poems: &[PoemLine],
    out: &std::path::Path,
) -> Result<(), Box<dyn std::error::Error>> {
    let mut verdicts: BTreeMap<String, usize> = BTreeMap::new();
    let mut proposed: BTreeMap<String, usize> = BTreeMap::new();
    let mut proposals = String::from("slug\tlabel\tproposed\tfit\tnext\tfirst_verse\n");
    let mut labelled = String::from("slug\tlabel\tverdict\tdetected\tfit\tfirst_verse\n");
    let mut proposal_count: usize = 0;
    for poem in poems {
        let parts = hemistichs(poem);
        let verses: Vec<&[&str]> = parts.chunks(1).collect();
        let scan = prosody.scan_nabati_poem(&verses);
        let verdict = match scan.verdict {
            Verdict::Abstained(reason) => format!("abstained, {reason:?}"),
            Verdict::Detected => String::from("Detected"),
            Verdict::Ambiguous => String::from("Ambiguous"),
        };
        let count = verdicts.entry(verdict.clone()).or_default();
        *count = count.saturating_add(1);
        let top = scan.candidates.first();
        let fit = top.map_or_else(String::new, fit_text);
        let first = parts
            .iter()
            .take(2)
            .copied()
            .collect::<Vec<_>>()
            .join(" * ");
        if poem.meter != UNKNOWN_LABEL {
            writeln!(
                labelled,
                "{}\t{}\t{verdict}\t{}\t{fit}\t{first}",
                poem.slug,
                poem.meter,
                top.map_or("-", |candidate| candidate.meter.as_str())
            )?;
        }
        let Some(candidate) = top.filter(|candidate| {
            scan.verdict == Verdict::Detected
                && candidate.scanned_verse_count >= MIN_SCANNED_VERSES
                && candidate.fitting_verse_count.saturating_mul(100)
                    >= candidate
                        .scanned_verse_count
                        .saturating_mul(PROPOSAL_FIT_PERCENT)
        }) else {
            continue;
        };
        proposal_count = proposal_count.saturating_add(1);
        let count = proposed.entry(candidate.meter.clone()).or_default();
        *count = count.saturating_add(1);
        let next = scan
            .candidates
            .get(1)
            .map(|other| format!("{} {}", other.meter, fit_text(other)))
            .unwrap_or_default();
        writeln!(
            proposals,
            "{}\t{}\t{}\t{fit}\t{next}\t{first}",
            poem.slug, poem.meter, candidate.meter
        )?;
    }
    let mut summary = format!(
        "# Nabati report\n\nEach hemistich is scanned on its own, so fit counts are hemistichs.\n\n- Poems: {}\n- Proposals (detected, at least {MIN_SCANNED_VERSES} hemistichs, at least {PROPOSAL_FIT_PERCENT}% fit): {proposal_count}\n\n| Verdict | Poems |\n| --- | --- |\n",
        poems.len()
    );
    for (verdict, count) in &verdicts {
        writeln!(summary, "| {verdict} | {count} |")?;
    }
    summary.push_str("\n| Proposed meter | Poems |\n| --- | --- |\n");
    for (meter, count) in &proposed {
        writeln!(summary, "| {meter} | {count} |")?;
    }
    fs::write(out.join("summary.md"), &summary)?;
    fs::write(out.join("proposals.tsv"), proposals)?;
    fs::write(out.join("labelled.tsv"), labelled)?;
    io::stdout().lock().write_all(summary.as_bytes())?;
    Ok(())
}

const MAIN_METER_PERCENT: usize = 75;

fn muwashshah_report(
    prosody: &Prosody,
    poems: &[PoemLine],
    out: &std::path::Path,
) -> Result<(), Box<dyn std::error::Error>> {
    let mut lines = String::from("slug\tlabel\tlines\tdetected_lines\tmeters\tfirst_verse\n");
    let mut one_meter: usize = 0;
    let mut mixed: usize = 0;
    let mut undetected: usize = 0;
    let mut main_meters: BTreeMap<String, usize> = BTreeMap::new();
    let mut scanned: usize = 0;
    for poem in poems.iter().filter(|poem| poem.meter == "almuwashshah") {
        scanned = scanned.saturating_add(1);
        let verses: Vec<Vec<&str>> = poem
            .verses
            .iter()
            .map(|verse| verse.iter().map(String::as_str).collect())
            .collect();
        let verse_slices: Vec<&[&str]> = verses.iter().map(Vec::as_slice).collect();
        let scan = prosody.scan_muwashshah(&verse_slices);
        let detected: usize = scan.meters.iter().map(|(_, count)| *count).sum();
        match scan.meters.first() {
            None => undetected = undetected.saturating_add(1),
            Some((meter, count))
                if count.saturating_mul(100)
                    >= scan.lines.len().saturating_mul(MAIN_METER_PERCENT) =>
            {
                one_meter = one_meter.saturating_add(1);
                let entry = main_meters.entry(meter.clone()).or_default();
                *entry = entry.saturating_add(1);
            }
            Some(_) => mixed = mixed.saturating_add(1),
        }
        let meters = scan
            .meters
            .iter()
            .map(|(meter, count)| format!("{meter} {count}"))
            .collect::<Vec<_>>()
            .join(", ");
        writeln!(
            lines,
            "{}\t{}\t{}\t{detected}\t{meters}\t{}",
            poem.slug,
            poem.meter,
            scan.lines.len(),
            poem.verses
                .first()
                .map(|verse| verse.join(" * "))
                .unwrap_or_default()
        )?;
    }
    let mut summary = format!(
        "# Muwashshah report\n\nEach line (part) is scanned on its own. The label stays; this report only lists meters.\n\n- Poems: {scanned}\n- One meter for at least {MAIN_METER_PERCENT}% of lines: {one_meter}\n- Several meters: {mixed}\n- No line detected: {undetected}\n\n| Main meter | Poems |\n| --- | --- |\n"
    );
    for (meter, count) in &main_meters {
        writeln!(summary, "| {meter} | {count} |")?;
    }
    fs::write(out.join("summary.md"), &summary)?;
    fs::write(out.join("muwashshah.tsv"), lines)?;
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
