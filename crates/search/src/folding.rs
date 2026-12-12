use fancy_regex::Regex;

pub(crate) enum CharFilter {
    Mapping(Vec<(char, String)>),
    Pattern { regex: Regex, replacement: String },
}

pub(crate) struct Filtered {
    pub(crate) letters: Vec<char>,
    stages: Vec<Vec<(usize, isize)>>,
}

impl Filtered {
    pub(crate) fn original_offset(&self, offset: usize) -> usize {
        let mut corrected = offset;
        for corrections in self.stages.iter().rev() {
            corrected = correct(corrections, corrected);
        }
        corrected
    }
}

fn correct(corrections: &[(usize, isize)], offset: usize) -> usize {
    let at = corrections.partition_point(|(point, _)| *point <= offset);
    let Some(index) = at.checked_sub(1) else {
        return offset;
    };
    corrections
        .get(index)
        .map_or(offset, |(_, diff)| offset.saturating_add_signed(*diff))
}

fn add_correction(corrections: &mut Vec<(usize, isize)>, offset: usize, cumulative: isize) {
    if let Some(last) = corrections.last_mut()
        && last.0 == offset
    {
        last.1 = cumulative;
        return;
    }
    corrections.push((offset, cumulative));
}

fn signed(value: usize) -> isize {
    isize::try_from(value).unwrap_or(isize::MAX)
}

fn map_letters(letters: &[char], mappings: &[(char, String)]) -> (Vec<char>, Vec<(usize, isize)>) {
    let mut output = Vec::with_capacity(letters.len());
    let mut corrections = Vec::new();
    let mut cumulative: isize = 0;
    for letter in letters {
        let Some((_, replacement)) = mappings.iter().find(|(key, _)| key == letter) else {
            output.push(*letter);
            continue;
        };
        let replaced: Vec<char> = replacement.chars().collect();
        let diff = 1_isize.saturating_sub(signed(replaced.len()));
        output.extend(replaced);
        if diff > 0 {
            cumulative = cumulative.saturating_add(diff);
            add_correction(&mut corrections, output.len(), cumulative);
        } else if diff < 0 {
            let start = output.len().saturating_sub(diff.unsigned_abs());
            for extra in 0..diff.unsigned_abs() {
                cumulative = cumulative.saturating_sub(1);
                add_correction(&mut corrections, start.saturating_add(extra), cumulative);
            }
        }
    }
    (output, corrections)
}

fn expand(replacement: &str, captures: &fancy_regex::Captures<'_, str>) -> String {
    let mut out = String::new();
    let mut letters = replacement.chars().peekable();
    while let Some(letter) = letters.next() {
        if letter == '$'
            && let Some(group) = letters.peek().and_then(|next| next.to_digit(10))
        {
            letters.next();
            let index = usize::try_from(group).unwrap_or_default();
            out.push_str(captures.get(index).map_or("", |found| found.as_str()));
            continue;
        }
        out.push(letter);
    }
    out
}

fn replace_pattern(
    letters: &[char],
    regex: &Regex,
    replacement: &str,
) -> (Vec<char>, Vec<(usize, isize)>) {
    let text: String = letters.iter().collect();
    let mut output: Vec<char> = Vec::with_capacity(letters.len());
    let mut corrections = Vec::new();
    let mut cumulative: isize = 0;
    let mut last_end = 0;
    for found in regex.captures_iter(text.as_str()) {
        let Ok(captures) = found else {
            break;
        };
        let Some(whole) = captures.get(0) else {
            continue;
        };
        let skipped = text.get(last_end..whole.start()).unwrap_or_default();
        output.extend(skipped.chars());
        last_end = whole.end();
        let group_size = whole.as_str().chars().count();
        let replaced: Vec<char> = expand(replacement, &captures).chars().collect();
        let before = output.len();
        let replacement_size = replaced.len();
        output.extend(replaced);
        if replacement_size < group_size {
            cumulative =
                cumulative.saturating_add(signed(group_size.saturating_sub(replacement_size)));
            add_correction(
                &mut corrections,
                before.saturating_add(replacement_size),
                cumulative,
            );
        } else {
            for index in group_size..replacement_size {
                cumulative = cumulative.saturating_sub(1);
                add_correction(&mut corrections, before.saturating_add(index), cumulative);
            }
        }
    }
    output.extend(text.get(last_end..).unwrap_or_default().chars());
    (output, corrections)
}

pub(crate) fn apply(filters: &[&CharFilter], text: &str) -> Filtered {
    let mut letters: Vec<char> = text.chars().collect();
    let mut stages = Vec::with_capacity(filters.len());
    for filter in filters {
        let (output, corrections) = match filter {
            CharFilter::Mapping(mappings) => map_letters(&letters, mappings),
            CharFilter::Pattern { regex, replacement } => {
                replace_pattern(&letters, regex, replacement)
            }
        };
        letters = output;
        stages.push(corrections);
    }
    Filtered { letters, stages }
}

pub(crate) fn java_pattern(pattern: &str) -> String {
    const JAVA_SPACE: &str = " \\t\\n\\x0B\\f\\r";
    pattern
        .replace("\\s", &format!("[{JAVA_SPACE}]"))
        .replace("\\S", &format!("[^{JAVA_SPACE}]"))
}
