use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::fs;
use std::io::{self, BufRead, Write};
use std::num::NonZero;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::atomic::{AtomicUsize, Ordering};

use qafiyah_prosody::{
    Band, FreeVerseScan, PoemCandidate, PoemScan, Prosody, ProsodyError, Verdict, band,
};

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

fn in_parallel<T: Sync, R: Send>(
    items: &[T],
    work: impl Fn(&T) -> R + Sync,
) -> Result<Vec<R>, &'static str> {
    let workers = std::thread::available_parallelism().map_or(1, NonZero::get);
    let next = AtomicUsize::new(0);
    let mut found: Vec<(usize, R)> = std::thread::scope(|scope| {
        let handles: Vec<_> = (0..workers)
            .map(|_| {
                scope.spawn(|| {
                    let mut done = Vec::new();
                    loop {
                        let index = next.fetch_add(1, Ordering::Relaxed);
                        let Some(item) = items.get(index) else {
                            break;
                        };
                        done.push((index, work(item)));
                    }
                    done
                })
            })
            .collect();
        let mut found = Vec::with_capacity(items.len());
        for handle in handles {
            found.extend(handle.join().map_err(|_| "a worker thread panicked")?);
        }
        Ok::<_, &'static str>(found)
    })?;
    found.sort_by_key(|(index, _)| *index);
    Ok(found.into_iter().map(|(_, result)| result).collect())
}

fn learn(poems: &[&PoemLine]) -> Result<Prosody, ProsodyError> {
    let mut prosody = Prosody::new()?;
    for part in poems
        .iter()
        .flat_map(|poem| poem.verses.iter().flatten())
        .flat_map(|part| part.split('*'))
    {
        prosody.learn_part(part);
    }
    Ok(prosody)
}

struct Banded {
    band: Band,
    same: Option<bool>,
    row: String,
}

#[derive(Default)]
struct BandCount {
    unknown: usize,
    same: usize,
    other: usize,
}

struct Bands {
    counts: BTreeMap<Band, BandCount>,
    unknown_rows: String,
    labelled_rows: String,
}

fn percent(part: usize, whole: usize) -> String {
    let tenths = part
        .saturating_mul(1000)
        .checked_div(whole)
        .unwrap_or_default();
    format!(
        "{}.{}%",
        tenths.checked_div(10).unwrap_or_default(),
        tenths.checked_rem(10).unwrap_or_default()
    )
}

impl Bands {
    fn new() -> Self {
        Self {
            counts: BTreeMap::new(),
            unknown_rows: String::from(
                "slug\tband\tmeter\tfit\tmargin\tnext_meter\tverdict\tfirst_verse\n",
            ),
            labelled_rows: String::from(
                "slug\tband\tlabel\tmeter\tfit\tmargin\tnext_meter\tverdict\tfirst_verse\n",
            ),
        }
    }

    fn add(&mut self, banded: &Option<Banded>) {
        let Some(banded) = banded else {
            return;
        };
        let count = self.counts.entry(banded.band).or_default();
        match banded.same {
            None => {
                count.unknown = count.unknown.saturating_add(1);
                self.unknown_rows.push_str(&banded.row);
            }
            Some(same) => {
                if same {
                    count.same = count.same.saturating_add(1);
                } else {
                    count.other = count.other.saturating_add(1);
                }
                self.labelled_rows.push_str(&banded.row);
            }
        }
    }

    fn summarize(&self, summary: &mut String, unit: &str) -> std::fmt::Result {
        writeln!(
            summary,
            "\n## Confidence bands\n\nEvery poem with a best meter gets a band. A: detected, at least 3 {unit} scanned, at least 90% fit. B: detected, 80% to 90% fit. C: detected, under 80% fit or fewer than 3 {unit} scanned. D: not detected (too few {unit} fit, too close, or ambiguous), best meter by score. Accuracy is measured on labelled poems: the label is hidden, and the best meter is compared with the label's family.\n\n| Band | Unknown poems | Unknown, this band and above | Labelled poems | Same family | Accuracy |\n| --- | --- | --- | --- | --- | --- |"
        )?;
        let mut cumulative: usize = 0;
        for letter in Band::ALL {
            let empty = BandCount::default();
            let count = self.counts.get(&letter).unwrap_or(&empty);
            cumulative = cumulative.saturating_add(count.unknown);
            let labelled = count.same.saturating_add(count.other);
            writeln!(
                summary,
                "| {} | {} | {cumulative} | {labelled} | {} | {} |",
                letter.letter(),
                count.unknown,
                count.same,
                percent(count.same, labelled)
            )?;
        }
        Ok(())
    }

    fn write(&self, out: &std::path::Path) -> io::Result<()> {
        fs::write(out.join("proposals-by-band.tsv"), &self.unknown_rows)?;
        fs::write(out.join("labelled-by-band.tsv"), &self.labelled_rows)
    }
}

fn margin_text(margin: u32) -> String {
    if margin == u32::MAX {
        String::from("-")
    } else {
        margin.to_string()
    }
}

fn banded_poem(poem: &PoemLine, scan: &PoemScan, label: Option<(&str, &str)>) -> Option<Banded> {
    let top = scan.candidates.first()?;
    let found = band(
        scan.verdict,
        top.fitting_verse_count,
        top.scanned_verse_count,
    );
    let next = scan
        .candidates
        .get(1)
        .map(|other| format!("{} {}", other.meter, fit_text(other)))
        .unwrap_or_default();
    let label_columns = label.map_or_else(String::new, |(slug, _)| format!("{slug}\t"));
    let row = format!(
        "{}\t{}\t{label_columns}{}\t{}\t{}\t{next}\t{:?}\t{}\n",
        poem.slug,
        found.letter(),
        table_slug(top),
        fit_text(top),
        margin_text(top.margin),
        scan.verdict,
        first_verse(poem)
    );
    Some(Banded {
        band: found,
        same: label.map(|(_, family)| top.meter == family),
        row,
    })
}

fn first_verse(poem: &PoemLine) -> String {
    poem.verses
        .first()
        .map(|verse| verse.join(" * "))
        .unwrap_or_default()
}

enum Outcome {
    Same,
    Other,
    Ambiguous,
    Abstained,
}

enum RowKind {
    Unknown,
    Skipped(String),
    Labelled(String, Outcome),
}

struct ClassicalRow {
    kind: RowKind,
    banded: Option<Banded>,
    proposal: String,
    shape: String,
    fix: String,
    review: String,
    disagreement: String,
    abstention: String,
    deviating: String,
}

impl ClassicalRow {
    fn new(kind: RowKind) -> Self {
        Self {
            kind,
            banded: None,
            proposal: String::new(),
            shape: String::new(),
            fix: String::new(),
            review: String::new(),
            disagreement: String::new(),
            abstention: String::new(),
            deviating: String::new(),
        }
    }
}

fn classical_row(prosody: &Prosody, poem: &PoemLine) -> Result<ClassicalRow, std::fmt::Error> {
    let verses: Vec<Vec<&str>> = poem
        .verses
        .iter()
        .map(|verse| verse.iter().map(String::as_str).collect())
        .collect();
    let verse_slices: Vec<&[&str]> = verses.iter().map(Vec::as_slice).collect();
    if poem.meter == UNKNOWN_LABEL {
        let scan = prosody.scan_poem(&verse_slices);
        let mut row = ClassicalRow::new(RowKind::Unknown);
        row.banded = banded_poem(poem, &scan, None);
        if let Some(top) = scan.candidates.first()
            && failed_rule(prosody, poem, &scan, None).is_none()
        {
            writeln!(
                row.proposal,
                "{}\t{}\t{}\t{}",
                poem.slug,
                table_slug(top),
                fit_text(top),
                first_verse(poem)
            )?;
        }
        return Ok(row);
    }
    let Some(label) = prosody.family_of(&poem.meter).map(str::to_string) else {
        return Ok(ClassicalRow::new(RowKind::Skipped(poem.meter.clone())));
    };
    let scan = prosody.scan_poem(&verse_slices);
    let top = scan.candidates.first();
    let fit = top.map_or_else(String::new, fit_text);
    let first = first_verse(poem);
    let outcome = match scan.verdict {
        Verdict::Detected if top.is_some_and(|candidate| candidate.meter == label) => Outcome::Same,
        Verdict::Detected => Outcome::Other,
        Verdict::Ambiguous => Outcome::Ambiguous,
        Verdict::Abstained(_) => Outcome::Abstained,
    };
    let mut row = ClassicalRow::new(RowKind::Labelled(label.clone(), outcome));
    row.banded = banded_poem(poem, &scan, Some((&poem.meter, &label)));
    match (&row.kind, top) {
        (RowKind::Labelled(_, Outcome::Same), Some(candidate)) => {
            if table_slug(candidate) != poem.meter
                && prosody.produces(&poem.meter)
                && failed_rule(prosody, poem, &scan, None).is_none()
            {
                writeln!(
                    row.shape,
                    "{}\t{}\t{}\t{}\t{first}",
                    poem.slug,
                    poem.meter,
                    table_slug(candidate),
                    fit_text(candidate)
                )?;
            }
        }
        (RowKind::Labelled(_, Outcome::Other), Some(candidate)) => {
            match failed_rule(prosody, poem, &scan, Some(&label)) {
                None => {
                    let label_fit = scan
                        .candidates
                        .iter()
                        .find(|other| other.meter == label)
                        .map_or(0, |other| other.fitting_verse_count);
                    writeln!(
                        row.fix,
                        "{}\t{}\t{}\t{}\t{label_fit}\t{first}",
                        poem.slug,
                        poem.meter,
                        table_slug(candidate),
                        fit_text(candidate)
                    )?;
                }
                Some(reason) => {
                    writeln!(
                        row.review,
                        "{}\t{}\t{}\t{}\t{reason}\t{first}",
                        poem.slug,
                        poem.meter,
                        table_slug(candidate),
                        fit_text(candidate)
                    )?;
                }
            }
            writeln!(
                row.disagreement,
                "{}\t{label}\t{}\t{fit}\t{}\t{}\t{first}",
                poem.slug, candidate.meter, candidate.score, candidate.margin,
            )?;
        }
        _ => {}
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
            row.abstention,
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
                row.deviating,
                "{}\t{label}\t{}\t{:?}\t{position}\t{scansion}\t{}",
                poem.slug,
                top.map_or("-", |candidate| candidate.meter.as_str()),
                scan.verdict,
                verse.join(" * ")
            )?;
        }
    }
    Ok(row)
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
    let mut learned: Vec<PoemLine> = Vec::new();
    for path in &options.learn {
        for line in io::BufReader::new(fs::File::open(path)?).lines() {
            learned.push(serde_json::from_str(&line?)?);
        }
    }
    let workers = std::thread::available_parallelism().map_or(1, NonZero::get);
    let share = poems
        .len()
        .saturating_add(learned.len())
        .checked_div(workers)
        .unwrap_or_default()
        .saturating_add(1);
    let all: Vec<&PoemLine> = learned.iter().chain(&poems).collect();
    let shares: Vec<&[&PoemLine]> = all.chunks(share).collect();
    for table in in_parallel(&shares, |share| learn(share))? {
        prosody.absorb_words(table?);
    }
    drop(shares);
    drop(all);
    drop(learned);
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
    let mut bands = Bands::new();
    let rows = in_parallel(&poems, |poem| classical_row(&prosody, poem))?;
    for row in rows {
        let row = row?;
        bands.add(&row.banded);
        match row.kind {
            RowKind::Unknown => {
                review.unknown_count = review.unknown_count.saturating_add(1);
                if !row.proposal.is_empty() {
                    review.proposal_count = review.proposal_count.saturating_add(1);
                    review.proposals.push_str(&row.proposal);
                }
            }
            RowKind::Skipped(meter) => {
                let count = skipped.entry(meter).or_default();
                *count = count.saturating_add(1);
            }
            RowKind::Labelled(label, outcome) => {
                let tally = per_meter.entry(label).or_default();
                tally.poems = tally.poems.saturating_add(1);
                match outcome {
                    Outcome::Same => {
                        tally.detected_correct = tally.detected_correct.saturating_add(1);
                    }
                    Outcome::Other => {
                        tally.detected_wrong = tally.detected_wrong.saturating_add(1);
                    }
                    Outcome::Ambiguous => tally.ambiguous = tally.ambiguous.saturating_add(1),
                    Outcome::Abstained => tally.abstained = tally.abstained.saturating_add(1),
                }
                if !row.shape.is_empty() {
                    review.shape_count = review.shape_count.saturating_add(1);
                    review.shapes.push_str(&row.shape);
                }
                if !row.fix.is_empty() {
                    review.fix_count = review.fix_count.saturating_add(1);
                    review.fix_list.push_str(&row.fix);
                }
                if !row.review.is_empty() {
                    review.review_count = review.review_count.saturating_add(1);
                    review.needs_review.push_str(&row.review);
                }
                disagreements.push_str(&row.disagreement);
                abstentions.push_str(&row.abstention);
                deviating.push_str(&row.deviating);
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
    bands.summarize(&mut summary, "verses")?;
    bands.write(&options.out)?;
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

enum FreeKind {
    ClassicalLines,
    Unlabelled,
    Skipped(String),
    Labelled(String, Outcome),
}

struct FreeRow {
    kind: FreeKind,
    banded: Option<Banded>,
    proposal: String,
    disagreement: String,
}

fn banded_free_verse(
    poem: &PoemLine,
    scan: &FreeVerseScan,
    first: &str,
    label: Option<(&str, &str)>,
) -> Option<Banded> {
    let top = scan.candidates.first()?;
    let found = band(scan.verdict, top.fitting_line_count, top.scanned_line_count);
    let next = scan.candidates.get(1);
    let margin = next.map_or_else(
        || String::from("-"),
        |other| other.cost.saturating_sub(top.cost).to_string(),
    );
    let next_meter = next
        .map(|other| {
            format!(
                "{} {}/{}",
                other.meter, other.fitting_line_count, other.scanned_line_count
            )
        })
        .unwrap_or_default();
    let label_columns = label.map_or_else(String::new, |(slug, _)| format!("{slug}\t"));
    let row = format!(
        "{}\t{}\t{label_columns}{}\t{}/{}\t{margin}\t{next_meter}\t{:?}\t{first}\n",
        poem.slug,
        found.letter(),
        top.meter,
        top.fitting_line_count,
        top.scanned_line_count,
        scan.verdict,
    );
    Some(Banded {
        band: found,
        same: label.map(|(_, family)| top.meter == family),
        row,
    })
}

fn free_verse_row(prosody: &Prosody, poem: &PoemLine) -> Result<FreeRow, std::fmt::Error> {
    let lines: Vec<&str> = poem.verses.iter().flatten().map(String::as_str).collect();
    let mut row = FreeRow {
        kind: FreeKind::ClassicalLines,
        banded: None,
        proposal: String::new(),
        disagreement: String::new(),
    };
    if lines.iter().any(|line| line.contains('*')) {
        return Ok(row);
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
    let is_unlabelled = poem.meter == UNKNOWN_LABEL || poem.meter == "shirtafila";
    let label = if is_unlabelled {
        None
    } else {
        free_verse_label(prosody, &poem.meter).filter(|family| {
            scan.candidates
                .iter()
                .any(|candidate| candidate.meter == *family)
        })
    };
    let Some(label) = label else {
        if is_unlabelled {
            row.kind = FreeKind::Unlabelled;
            row.banded = banded_free_verse(poem, &scan, first, None);
            if let Some(candidate) = top.filter(|candidate| {
                candidate.fitting_line_count.saturating_mul(100)
                    >= candidate
                        .scanned_line_count
                        .saturating_mul(PROPOSAL_FIT_PERCENT)
            }) {
                writeln!(
                    row.proposal,
                    "{}\t{}\t{}\t{fit}\t{}\t{first}",
                    poem.slug, poem.meter, candidate.meter, candidate.cost
                )?;
            }
        } else {
            row.kind = FreeKind::Skipped(poem.meter.clone());
        }
        return Ok(row);
    };
    row.banded = banded_free_verse(poem, &scan, first, Some((&poem.meter, label)));
    let outcome = match (top, scan.verdict) {
        (Some(candidate), _) if candidate.meter == label => Outcome::Same,
        (Some(candidate), _) => {
            writeln!(
                row.disagreement,
                "{}\t{label}\t{}\t{fit}\t{}\t{first}",
                poem.slug, candidate.meter, candidate.cost
            )?;
            Outcome::Other
        }
        (None, Verdict::Ambiguous) => Outcome::Ambiguous,
        (None, _) => Outcome::Abstained,
    };
    row.kind = FreeKind::Labelled(label.to_string(), outcome);
    Ok(row)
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
    let mut bands = Bands::new();
    for row in in_parallel(poems, |poem| free_verse_row(prosody, poem))? {
        let row = row?;
        bands.add(&row.banded);
        match row.kind {
            FreeKind::ClassicalLines => classical_lines = classical_lines.saturating_add(1),
            FreeKind::Unlabelled => {
                unlabelled = unlabelled.saturating_add(1);
                if !row.proposal.is_empty() {
                    proposal_count = proposal_count.saturating_add(1);
                    proposals.push_str(&row.proposal);
                }
            }
            FreeKind::Skipped(meter) => {
                let count = skipped.entry(meter).or_default();
                *count = count.saturating_add(1);
            }
            FreeKind::Labelled(label, outcome) => {
                let tally = per_meter.entry(label).or_default();
                tally.poems = tally.poems.saturating_add(1);
                match outcome {
                    Outcome::Same => {
                        tally.detected_correct = tally.detected_correct.saturating_add(1);
                    }
                    Outcome::Other => {
                        tally.detected_wrong = tally.detected_wrong.saturating_add(1);
                    }
                    Outcome::Ambiguous => tally.ambiguous = tally.ambiguous.saturating_add(1),
                    Outcome::Abstained => tally.abstained = tally.abstained.saturating_add(1),
                }
                disagreements.push_str(&row.disagreement);
            }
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
    bands.summarize(&mut summary, "lines")?;
    bands.write(out)?;
    fs::write(out.join("summary.md"), &summary)?;
    fs::write(out.join("disagreements.tsv"), disagreements)?;
    fs::write(out.join("proposals.tsv"), proposals)?;
    io::stdout().lock().write_all(summary.as_bytes())?;
    Ok(())
}

fn parts_of(poem: &PoemLine) -> Vec<&str> {
    poem.verses
        .iter()
        .flatten()
        .flat_map(|part| part.split('*'))
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .collect()
}

struct NabatiRow {
    verdict: String,
    banded: Option<Banded>,
    labelled: String,
    proposal: String,
    proposed: Option<String>,
}

fn half_meter(prosody: &Prosody, parts: &[&str], half: usize) -> Option<String> {
    let verses: Vec<&[&str]> = parts
        .chunks(2)
        .enumerate()
        .filter(|(index, _)| index.checked_rem(2) == Some(half))
        .flat_map(|(_, verse)| verse.chunks(1))
        .collect();
    prosody
        .scan_nabati_poem(&verses)
        .candidates
        .first()
        .map(|top| top.meter.clone())
}

fn nabati_row(prosody: &Prosody, poem: &PoemLine) -> Result<NabatiRow, std::fmt::Error> {
    let parts = parts_of(poem);
    let verses: Vec<&[&str]> = parts.chunks(1).collect();
    let scan = prosody.scan_nabati_poem(&verses);
    let verdict = match scan.verdict {
        Verdict::Abstained(reason) => format!("abstained, {reason:?}"),
        Verdict::Detected => String::from("Detected"),
        Verdict::Ambiguous => String::from("Ambiguous"),
    };
    let top = scan.candidates.first();
    let fit = top.map_or_else(String::new, fit_text);
    let first = parts
        .iter()
        .take(2)
        .copied()
        .collect::<Vec<_>>()
        .join(" * ");
    let next = scan
        .candidates
        .get(1)
        .map(|other| format!("{} {}", other.meter, fit_text(other)))
        .unwrap_or_default();
    let mut row = NabatiRow {
        verdict,
        banded: None,
        labelled: String::new(),
        proposal: String::new(),
        proposed: None,
    };
    if let Some(candidate) = top {
        let found = band(
            scan.verdict,
            candidate.fitting_verse_count,
            candidate.scanned_verse_count,
        );
        let halves_agree = (parts.len() >= MIN_HALVED_PARTS).then(|| {
            [0, 1]
                .iter()
                .all(|half| half_meter(prosody, &parts, *half).as_ref() == Some(&candidate.meter))
        });
        row.banded = Some(Banded {
            band: found,
            same: halves_agree,
            row: format!(
                "{}\t{}\t{}\t{fit}\t{}\t{next}\t{}\t{}\t{first}\n",
                poem.slug,
                found.letter(),
                candidate.meter,
                margin_text(candidate.margin),
                row.verdict,
                match halves_agree {
                    Some(true) => "same",
                    Some(false) => "other",
                    None => "-",
                },
            ),
        });
    }
    if poem.meter != UNKNOWN_LABEL {
        writeln!(
            row.labelled,
            "{}\t{}\t{}\t{}\t{fit}\t{first}",
            poem.slug,
            poem.meter,
            row.verdict,
            top.map_or("-", |candidate| candidate.meter.as_str())
        )?;
    }
    if let Some(candidate) = top.filter(|candidate| {
        scan.verdict == Verdict::Detected
            && candidate.scanned_verse_count >= MIN_SCANNED_VERSES
            && candidate.fitting_verse_count.saturating_mul(100)
                >= candidate
                    .scanned_verse_count
                    .saturating_mul(PROPOSAL_FIT_PERCENT)
    }) {
        row.proposed = Some(candidate.meter.clone());
        writeln!(
            row.proposal,
            "{}\t{}\t{}\t{fit}\t{next}\t{first}",
            poem.slug, poem.meter, candidate.meter
        )?;
    }
    Ok(row)
}

const MIN_HALVED_PARTS: usize = 12;

fn nabati_report(
    prosody: &Prosody,
    poems: &[PoemLine],
    out: &std::path::Path,
) -> Result<(), Box<dyn std::error::Error>> {
    let mut verdicts: BTreeMap<String, usize> = BTreeMap::new();
    let mut proposed: BTreeMap<String, usize> = BTreeMap::new();
    let mut proposals = String::from("slug\tlabel\tproposed\tfit\tnext\tfirst_verse\n");
    let mut labelled = String::from("slug\tlabel\tverdict\tdetected\tfit\tfirst_verse\n");
    let mut by_band =
        String::from("slug\tband\tmeter\tfit\tmargin\tnext_meter\tverdict\thalves\tfirst_verse\n");
    let mut counts: BTreeMap<Band, BandCount> = BTreeMap::new();
    let mut proposal_count: usize = 0;
    for row in in_parallel(poems, |poem| nabati_row(prosody, poem))? {
        let row = row?;
        let count = verdicts.entry(row.verdict).or_default();
        *count = count.saturating_add(1);
        labelled.push_str(&row.labelled);
        if let Some(banded) = &row.banded {
            let count = counts.entry(banded.band).or_default();
            count.unknown = count.unknown.saturating_add(1);
            match banded.same {
                Some(true) => count.same = count.same.saturating_add(1),
                Some(false) => count.other = count.other.saturating_add(1),
                None => {}
            }
            by_band.push_str(&banded.row);
        }
        if let Some(meter) = row.proposed {
            proposal_count = proposal_count.saturating_add(1);
            let count = proposed.entry(meter).or_default();
            *count = count.saturating_add(1);
            proposals.push_str(&row.proposal);
        }
    }
    let mut summary = format!(
        "# Nabati report\n\nEach part is scanned on its own, so fit counts are parts.\n\n- Poems: {}\n- Proposals (detected, at least {MIN_SCANNED_VERSES} parts, at least {PROPOSAL_FIT_PERCENT}% fit): {proposal_count}\n\n| Verdict | Poems |\n| --- | --- |\n",
        poems.len()
    );
    for (verdict, count) in &verdicts {
        writeln!(summary, "| {verdict} | {count} |")?;
    }
    summary.push_str("\n| Proposed meter | Poems |\n| --- | --- |\n");
    for (meter, count) in &proposed {
        writeln!(summary, "| {meter} | {count} |")?;
    }
    writeln!(
        summary,
        "\n## Confidence bands\n\nBands follow the classical rule, counted in parts. Nabati poems have no meter labels, so accuracy cannot be measured from labels. The check here is weaker: a poem of at least {MIN_HALVED_PARTS} parts is cut into its odd and its even verses, and the halves agree when both give the same best meter as the whole poem. Agreement shows that the meter is stable. It does not show that the meter is right.\n\n| Band | Poems | This band and above | Halved poems | Halves agree | Agreement |\n| --- | --- | --- | --- | --- | --- |"
    )?;
    let mut cumulative: usize = 0;
    for letter in Band::ALL {
        let empty = BandCount::default();
        let count = counts.get(&letter).unwrap_or(&empty);
        cumulative = cumulative.saturating_add(count.unknown);
        let halved = count.same.saturating_add(count.other);
        writeln!(
            summary,
            "| {} | {} | {cumulative} | {halved} | {} | {} |",
            letter.letter(),
            count.unknown,
            count.same,
            percent(count.same, halved)
        )?;
    }
    fs::write(out.join("summary.md"), &summary)?;
    fs::write(out.join("proposals.tsv"), proposals)?;
    fs::write(out.join("proposals-by-band.tsv"), by_band)?;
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
    let mut rows = String::from("slug\tlabel\tparts\tdetected_parts\tmeters\tfirst_verse\n");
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
                    >= scan.parts.len().saturating_mul(MAIN_METER_PERCENT) =>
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
            rows,
            "{}\t{}\t{}\t{detected}\t{meters}\t{}",
            poem.slug,
            poem.meter,
            scan.parts.len(),
            poem.verses
                .first()
                .map(|verse| verse.join(" * "))
                .unwrap_or_default()
        )?;
    }
    let mut summary = format!(
        "# Muwashshah report\n\nEach part is scanned on its own. The label stays; this report only lists meters.\n\n- Poems: {scanned}\n- One meter for at least {MAIN_METER_PERCENT}% of parts: {one_meter}\n- Several meters: {mixed}\n- No part detected: {undetected}\n\n| Main meter | Poems |\n| --- | --- |\n"
    );
    for (meter, count) in &main_meters {
        writeln!(summary, "| {meter} | {count} |")?;
    }
    fs::write(out.join("summary.md"), &summary)?;
    fs::write(out.join("muwashshah.tsv"), rows)?;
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
