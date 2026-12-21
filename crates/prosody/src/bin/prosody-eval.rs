use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt::Write as _;
use std::fs;
use std::io::{self, BufRead, Write};
use std::num::NonZero;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::atomic::{AtomicUsize, Ordering};

use qafiyah_prosody::{
    Band, FreeVerseScan, PoemCandidate, PoemScan, PoetOpinion, Prosody, ProsodyError,
    RhythmOpinion, RhythmScan, RhythmTable, RulesOpinion, Source, Verdict, band, decide,
    era_has_free_verse,
};

const UNKNOWN_LABEL: &str = "ghayrmaruf";
const MIN_SCANNED_VERSES: usize = 3;
const PROPOSAL_FIT_PERCENT: usize = 90;

#[derive(serde::Deserialize)]
struct PoemLine {
    slug: String,
    meter: String,
    #[serde(default)]
    poet: Option<String>,
    #[serde(default)]
    era: Option<String>,
    #[serde(default)]
    verses: Vec<Vec<String>>,
}

type PoetMeters = HashMap<String, BTreeMap<String, usize>>;

struct Context<'a> {
    prosody: &'a Prosody,
    rhythm: &'a RhythmTable,
    poets: &'a PoetMeters,
    vote_takes_detected: bool,
    dialect: &'a Prosody,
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

fn known_family<'a>(prosody: &'a Prosody, meters: &[&str], poem: &'a PoemLine) -> Option<&'a str> {
    free_verse_label(prosody, &poem.meter).filter(|family| meters.contains(family))
}

fn learn_rhythm(prosody: &Prosody, poems: &[&PoemLine], meters: &[&str]) -> RhythmTable {
    let mut table = RhythmTable::new(meters);
    for poem in poems {
        if let Some(family) = known_family(prosody, meters, poem) {
            for part in poem.verses.iter().flatten() {
                table.learn(family, &prosody.rhythm_signature(part));
            }
        }
    }
    table
}

struct Second {
    rhythm: RhythmScan,
    poet_top: usize,
    poet_next: usize,
    poet_total: usize,
}

impl Second {
    fn columns(&self) -> String {
        format!(
            "{}\t{:.3}\t{}\t{}/{}/{}",
            self.rhythm
                .votes
                .first()
                .map_or("-", |vote| vote.meter.as_str()),
            self.rhythm.margin(),
            self.rhythm.window_count,
            self.poet_top,
            self.poet_next,
            self.poet_total
        )
    }
}

fn second_opinion(
    context: &Context<'_>,
    poem: &PoemLine,
    label: Option<&str>,
    top: Option<&str>,
    next: Option<&str>,
) -> Second {
    let signatures: Vec<String> = poem
        .verses
        .iter()
        .flatten()
        .map(|part| context.prosody.rhythm_signature(part))
        .collect();
    let rhythm = context.rhythm.vote(&signatures, label);
    let known = poem.poet.as_ref().and_then(|poet| context.poets.get(poet));
    let count = |meter: Option<&str>| {
        meter
            .and_then(|meter| {
                known
                    .and_then(|counts| counts.get(meter))
                    .map(|count| count.saturating_sub(usize::from(label == Some(meter))))
            })
            .unwrap_or_default()
    };
    let total = known.map_or(0, |counts| counts.values().sum::<usize>());
    Second {
        rhythm,
        poet_top: count(top),
        poet_next: count(next),
        poet_total: total.saturating_sub(usize::from(label.is_some())),
    }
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
    source: Source,
    rule: &'static str,
    row: String,
}

#[derive(Default)]
struct BandCount {
    unknown: usize,
    unknown_by_rhythm: usize,
    same: usize,
    other: usize,
}

impl BandCount {
    fn labelled(&self) -> usize {
        self.same.saturating_add(self.other)
    }
}

struct Bands {
    rules: BTreeMap<(Band, &'static str), BandCount>,
    unknown_rows: String,
    labelled_rows: String,
}

fn as_number(count: usize) -> f64 {
    f64::from(u32::try_from(count).unwrap_or(u32::MAX))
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

const BAND_COLUMNS: &str = "meter\tnamed_by\trule\tfit\tmargin\tnext_meter\tverdict\trules_meter\trhythm\trhythm_margin\twindows\tpoet\tfirst_verse\n";

impl Bands {
    fn new() -> Self {
        Self {
            rules: BTreeMap::new(),
            unknown_rows: format!("slug\tband\t{BAND_COLUMNS}"),
            labelled_rows: format!("slug\tband\tlabel\t{BAND_COLUMNS}"),
        }
    }

    fn add(&mut self, banded: &Option<Banded>) {
        let Some(banded) = banded else {
            return;
        };
        let count = self.rules.entry((banded.band, banded.rule)).or_default();
        match banded.same {
            None => {
                count.unknown = count.unknown.saturating_add(1);
                if banded.source == Source::Rhythm {
                    count.unknown_by_rhythm = count.unknown_by_rhythm.saturating_add(1);
                }
                self.unknown_rows.push_str(&banded.row);
            }
            Some(true) => {
                count.same = count.same.saturating_add(1);
                self.labelled_rows.push_str(&banded.row);
            }
            Some(false) => {
                count.other = count.other.saturating_add(1);
                self.labelled_rows.push_str(&banded.row);
            }
        }
    }

    fn summarize(&self, summary: &mut String, unit: &str) -> std::fmt::Result {
        writeln!(
            summary,
            "\n## Confidence bands\n\nEvery poem gets one meter and a band. Two opinions name the meter: the rules (the scan of the {unit}) and the rhythm vote (the letter rhythms that the labelled poems of each meter use, counted without the poem itself and without its marks). The second table lists the rule that put a poem in its band.\n\n\"Accuracy\" is measured on labelled poems: the label is hidden, and the meter is compared with the label's family. The labels themselves are wrong in about 2% of poems, so no band can measure above about 98%. \"Expected for unknown\" weights the accuracy of each rule by the number of unknown poems under it, because unknown poems fall under the weaker rules of a band more often than labelled poems do.\n\n| Band | Unknown poems | Unknown, this band and above | Of them named by the rhythm vote | Labelled poems | Same family | Accuracy | Expected for unknown |\n| --- | --- | --- | --- | --- | --- | --- | --- |"
        )?;
        let mut cumulative: usize = 0;
        for letter in Band::ALL {
            let mut total = BandCount::default();
            let mut expected_right = 0.0_f64;
            let mut weighed: usize = 0;
            for ((_, _), count) in self.rules.iter().filter(|((band, _), _)| *band == letter) {
                total.unknown = total.unknown.saturating_add(count.unknown);
                total.unknown_by_rhythm = total
                    .unknown_by_rhythm
                    .saturating_add(count.unknown_by_rhythm);
                total.same = total.same.saturating_add(count.same);
                total.other = total.other.saturating_add(count.other);
                if count.labelled() > 0 {
                    expected_right += as_number(count.unknown) * as_number(count.same)
                        / as_number(count.labelled());
                    weighed = weighed.saturating_add(count.unknown);
                }
            }
            cumulative = cumulative.saturating_add(total.unknown);
            let expected = if weighed == 0 {
                String::from("-")
            } else {
                format!("{:.1}%", 100.0 * expected_right / as_number(weighed))
            };
            writeln!(
                summary,
                "| {} | {} | {cumulative} | {} | {} | {} | {} | {expected} |",
                letter.letter(),
                total.unknown,
                total.unknown_by_rhythm,
                total.labelled(),
                total.same,
                percent(total.same, total.labelled()),
            )?;
        }
        writeln!(
            summary,
            "\n| Band | Rule | Unknown poems | Labelled poems | Same family | Accuracy |\n| --- | --- | --- | --- | --- | --- |"
        )?;
        for ((letter, rule), count) in &self.rules {
            writeln!(
                summary,
                "| {} | {rule} | {} | {} | {} | {} |",
                letter.letter(),
                count.unknown,
                count.labelled(),
                count.same,
                percent(count.same, count.labelled()),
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

struct Rules {
    verdict: Verdict,
    meter: String,
    shown: String,
    next: Option<String>,
    next_text: String,
    fitting: usize,
    scanned: usize,
    margin: Option<u32>,
}

fn banded(
    context: &Context<'_>,
    poem: &PoemLine,
    label: Option<(&str, &str)>,
    rules: Option<&Rules>,
    first: &str,
) -> Option<Banded> {
    let second = second_opinion(
        context,
        poem,
        label.map(|(_, family)| family),
        rules.map(|rules| rules.meter.as_str()),
        rules.and_then(|rules| rules.next.as_deref()),
    );
    let rules_opinion = rules.map(|rules| RulesOpinion {
        verdict: rules.verdict,
        meter: &rules.meter,
        next: rules.next.as_deref(),
        fitting: rules.fitting,
        scanned: rules.scanned,
        margin: rules.margin.unwrap_or(u32::MAX),
    });
    let rhythm_opinion = second
        .rhythm
        .votes
        .first()
        .filter(|_| second.rhythm.window_count > 0)
        .map(|vote| RhythmOpinion {
            meter: &vote.meter,
            margin: second.rhythm.margin(),
            takes_detected: context.vote_takes_detected,
        });
    let decision = decide(
        rules_opinion.as_ref(),
        rhythm_opinion.as_ref(),
        PoetOpinion {
            top: second.poet_top,
            next: second.poet_next,
        },
    )?;
    let meter = match rules {
        Some(rules) if decision.source == Source::Rules => rules.shown.as_str(),
        _ => decision.meter.as_str(),
    };
    let label_columns = label.map_or_else(String::new, |(slug, _)| format!("{slug}\t"));
    let row = format!(
        "{}\t{}\t{label_columns}{meter}\t{}\t{}\t{}/{}\t{}\t{}\t{}\t{}\t{}\t{first}\n",
        poem.slug,
        decision.band.letter(),
        decision.source.name(),
        decision.rule,
        rules.map_or(0, |rules| rules.fitting),
        rules.map_or(0, |rules| rules.scanned),
        rules
            .and_then(|rules| rules.margin)
            .map_or_else(|| String::from("-"), |margin| margin.to_string()),
        rules.map_or("", |rules| rules.next_text.as_str()),
        rules.map_or_else(|| String::from("-"), |rules| format!("{:?}", rules.verdict)),
        rules.map_or("-", |rules| rules.shown.as_str()),
        second.columns(),
    );
    Some(Banded {
        band: decision.band,
        same: label.map(|(_, family)| decision.meter == family),
        source: decision.source,
        rule: decision.rule,
        row,
    })
}

fn banded_poem(
    context: &Context<'_>,
    poem: &PoemLine,
    scan: &PoemScan,
    label: Option<(&str, &str)>,
) -> Option<Banded> {
    let next = scan.candidates.get(1);
    let rules = scan.candidates.first().map(|top| Rules {
        verdict: scan.verdict,
        meter: top.meter.clone(),
        shown: table_slug(top),
        next: next.map(|other| other.meter.clone()),
        next_text: next
            .map(|other| format!("{} {}", other.meter, fit_text(other)))
            .unwrap_or_default(),
        fitting: top.fitting_verse_count,
        scanned: top.scanned_verse_count,
        margin: Some(top.margin).filter(|margin| *margin != u32::MAX),
    });
    banded(context, poem, label, rules.as_ref(), &first_verse(poem))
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
    nabati: String,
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
            nabati: String::new(),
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

fn nabati_candidate(context: &Context<'_>, poem: &PoemLine, banded: Option<&Banded>) -> String {
    let Some(banded) = banded.filter(|banded| matches!(banded.band, Band::D | Band::E)) else {
        return String::new();
    };
    let parts = parts_of(poem);
    let verses: Vec<&[&str]> = parts.chunks(1).collect();
    let scan = context.dialect.scan_nabati_poem(&verses);
    scan.candidates
        .first()
        .filter(|top| {
            band(
                scan.verdict,
                top.fitting_verse_count,
                top.scanned_verse_count,
            ) == Band::A
        })
        .map_or_else(String::new, |top| {
            format!(
                "{}\t{}\t{}\t{}\t{}\n",
                poem.slug,
                banded.band.letter(),
                top.meter,
                fit_text(top),
                first_verse(poem)
            )
        })
}

fn classical_row(context: &Context<'_>, poem: &PoemLine) -> Result<ClassicalRow, std::fmt::Error> {
    let prosody = context.prosody;
    let verses: Vec<Vec<&str>> = poem
        .verses
        .iter()
        .map(|verse| verse.iter().map(String::as_str).collect())
        .collect();
    let verse_slices: Vec<&[&str]> = verses.iter().map(Vec::as_slice).collect();
    if poem.meter == UNKNOWN_LABEL {
        let scan = prosody.scan_poem(&verse_slices);
        let mut row = ClassicalRow::new(RowKind::Unknown);
        row.banded = banded_poem(context, poem, &scan, None);
        row.nabati = nabati_candidate(context, poem, row.banded.as_ref());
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
    row.banded = banded_poem(context, poem, &scan, Some((&poem.meter, &label)));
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
    let own: HashSet<&str> = poems.iter().map(|poem| poem.slug.as_str()).collect();
    let mut learned: Vec<PoemLine> = Vec::new();
    for path in &options.learn {
        for line in io::BufReader::new(fs::File::open(path)?).lines() {
            let poem: PoemLine = serde_json::from_str(&line?)?;
            if !own.contains(poem.slug.as_str()) {
                learned.push(poem);
            }
        }
    }
    drop(own);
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
    let meters: Vec<String> = if options.free_verse {
        prosody.free_verse_slugs()
    } else if options.nabati || options.muwashshah {
        Vec::new()
    } else {
        prosody.meter_slugs()
    }
    .into_iter()
    .map(str::to_string)
    .collect();
    let meter_slugs: Vec<&str> = meters.iter().map(String::as_str).collect();
    let mut rhythm = RhythmTable::new(&meter_slugs);
    let mut poets = PoetMeters::new();
    if !meter_slugs.is_empty() {
        for table in in_parallel(&shares, |share| learn_rhythm(&prosody, share, &meter_slugs))? {
            rhythm.absorb(&table);
        }
        for poem in &all {
            if let (Some(poet), Some(family)) =
                (&poem.poet, known_family(&prosody, &meter_slugs, poem))
            {
                let count = poets
                    .entry(poet.clone())
                    .or_default()
                    .entry(family.to_string())
                    .or_default();
                *count = count.saturating_add(1);
            }
        }
    }
    drop(shares);
    drop(all);
    drop(learned);
    let dialect = Prosody::new()?;
    let context = Context {
        prosody: &prosody,
        rhythm: &rhythm,
        poets: &poets,
        vote_takes_detected: !options.free_verse,
        dialect: &dialect,
    };
    fs::create_dir_all(&options.out)?;
    if options.free_verse {
        return free_verse_report(&context, &poems, &options.out);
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
    let mut nabati_candidates = String::from("slug\tband\tnabati_meter\tnabati_fit\tfirst_verse\n");
    let mut nabati_count: usize = 0;
    let rows = in_parallel(&poems, |poem| classical_row(&context, poem))?;
    for row in rows {
        let row = row?;
        bands.add(&row.banded);
        if !row.nabati.is_empty() {
            nabati_count = nabati_count.saturating_add(1);
            nabati_candidates.push_str(&row.nabati);
        }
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
    writeln!(
        summary,
        "\nNabati candidates: {nabati_count} unknown poems of band D or E fit a nabati template when read as dialect (detected, at least 3 parts, at least 90% of the parts). Such a poem may be nabati verse stored as classical verse. The list is nabati-candidates.tsv. The template never changes the meter or the band."
    )?;
    bands.write(&options.out)?;
    fs::write(options.out.join("nabati-candidates.tsv"), nabati_candidates)?;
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
    BeforeFreeVerse,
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
    context: &Context<'_>,
    poem: &PoemLine,
    scan: &FreeVerseScan,
    first: &str,
    label: Option<(&str, &str)>,
) -> Option<Banded> {
    let next = scan.candidates.get(1);
    let rules = scan.candidates.first().map(|top| Rules {
        verdict: scan.verdict,
        meter: top.meter.clone(),
        shown: top.meter.clone(),
        next: next.map(|other| other.meter.clone()),
        next_text: next
            .map(|other| {
                format!(
                    "{} {}/{}",
                    other.meter, other.fitting_line_count, other.scanned_line_count
                )
            })
            .unwrap_or_default(),
        fitting: top.fitting_line_count,
        scanned: top.scanned_line_count,
        margin: next.map(|other| other.cost.saturating_sub(top.cost)),
    });
    banded(context, poem, label, rules.as_ref(), first)
}

fn free_verse_row(context: &Context<'_>, poem: &PoemLine) -> Result<FreeRow, std::fmt::Error> {
    let prosody = context.prosody;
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
    if poem
        .era
        .as_deref()
        .is_some_and(|era| !era_has_free_verse(era))
    {
        row.kind = FreeKind::BeforeFreeVerse;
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
            row.banded = banded_free_verse(context, poem, &scan, first, None);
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
    row.banded = banded_free_verse(context, poem, &scan, first, Some((&poem.meter, label)));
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
    context: &Context<'_>,
    poems: &[PoemLine],
    out: &std::path::Path,
) -> Result<(), Box<dyn std::error::Error>> {
    let mut per_meter: BTreeMap<String, Tally> = BTreeMap::new();
    let mut skipped: BTreeMap<String, usize> = BTreeMap::new();
    let mut classical_lines: usize = 0;
    let mut before_free_verse: usize = 0;
    let mut unlabelled: usize = 0;
    let mut disagreements = String::from("slug\tlabel\tdetected\tfit\tcost\tfirst_line\n");
    let mut proposals = String::from("slug\tlabel\tproposed\tfit\tcost\tfirst_line\n");
    let mut proposal_count: usize = 0;
    let mut bands = Bands::new();
    for row in in_parallel(poems, |poem| free_verse_row(context, poem))? {
        let row = row?;
        bands.add(&row.banded);
        match row.kind {
            FreeKind::BeforeFreeVerse => before_free_verse = before_free_verse.saturating_add(1),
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
        "- Skipped, classical verses stored as lines: {classical_lines}\n- Skipped, poet of an era before free verse (pre-Islamic to Abbasid): {before_free_verse}\n- Proposals for {unlabelled} poems without a named foot: {proposal_count}"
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
            source: Source::Rules,
            rule: "rules alone, by fit",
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
        let Some(count) = counts.get(&letter) else {
            continue;
        };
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
