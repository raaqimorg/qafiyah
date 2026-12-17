use qafiyah_search::TextField;

pub(crate) const MARK_OPEN: &str = "<mark>";

pub(crate) const MARK_CLOSE: &str = "</mark>";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Rule {
    Phrase,
    Every,
    Any,
}

#[derive(Clone, Debug)]
pub(crate) struct Mark {
    field: TextField,
    rule: Rule,
    terms: Vec<(usize, String)>,
}

impl Mark {
    pub(crate) fn phrase(field: TextField, terms: Vec<(usize, String)>) -> Self {
        Self {
            field,
            rule: Rule::Phrase,
            terms,
        }
    }

    pub(crate) fn every(field: TextField, terms: Vec<(usize, String)>) -> Self {
        Self {
            field,
            rule: Rule::Every,
            terms,
        }
    }

    pub(crate) fn any(field: TextField, terms: Vec<(usize, String)>) -> Self {
        Self {
            field,
            rule: Rule::Any,
            terms,
        }
    }
}

pub(crate) trait DocTerms {
    fn positions(&self, field: TextField, term: &str) -> Vec<u32>;
    fn spans(&self, field: TextField) -> &[(usize, usize)];
}

fn span_of(spans: &[(usize, usize)], position: u32) -> Option<(usize, usize)> {
    usize::try_from(position)
        .ok()
        .and_then(|at| spans.get(at))
        .copied()
}

fn phrase_spans(
    doc: &dyn DocTerms,
    field: TextField,
    terms: &[(usize, String)],
) -> Vec<(usize, usize)> {
    let mut wanted: Vec<(usize, &str)> = Vec::new();
    for (position, text) in terms {
        if wanted.iter().all(|(seen, _)| seen != position) {
            wanted.push((*position, text.as_str()));
        }
    }
    let Some((first_position, _)) = wanted.first().copied() else {
        return Vec::new();
    };
    let found: Vec<(u32, Vec<u32>)> = wanted
        .iter()
        .map(|(position, text)| {
            let offset = u32::try_from(position.saturating_sub(first_position)).unwrap_or(u32::MAX);
            (offset, doc.positions(field, text))
        })
        .collect();
    let spans = doc.spans(field);
    let Some((_, starts)) = found.first() else {
        return Vec::new();
    };
    starts
        .iter()
        .filter(|start| {
            found.iter().all(|(offset, positions)| {
                start
                    .checked_add(*offset)
                    .is_some_and(|wanted| positions.binary_search(&wanted).is_ok())
            })
        })
        .filter_map(|start| {
            let last = found
                .iter()
                .map(|(offset, _)| start.saturating_add(*offset))
                .max()
                .unwrap_or(*start);
            Some((span_of(spans, *start)?.0, span_of(spans, last)?.1))
        })
        .collect()
}

fn term_spans(
    doc: &dyn DocTerms,
    field: TextField,
    terms: &[(usize, String)],
) -> Vec<(usize, usize)> {
    let spans = doc.spans(field);
    terms
        .iter()
        .flat_map(|(_, text)| doc.positions(field, text))
        .filter_map(|position| span_of(spans, position))
        .collect()
}

fn merged(mut spans: Vec<(usize, usize)>) -> Vec<(usize, usize)> {
    spans.sort_unstable();
    let mut out: Vec<(usize, usize)> = Vec::new();
    for (start, end) in spans {
        match out.last_mut() {
            Some(last) if start < last.1 => last.1 = last.1.max(end),
            _ => out.push((start, end)),
        }
    }
    out
}

pub(crate) fn highlight(content: &str, marks: &[Mark], doc: &dyn DocTerms) -> Option<String> {
    let mut spans = Vec::new();
    for mark in marks {
        if mark.terms.is_empty() {
            continue;
        }
        match mark.rule {
            Rule::Phrase => spans.extend(phrase_spans(doc, mark.field, &mark.terms)),
            Rule::Any => spans.extend(term_spans(doc, mark.field, &mark.terms)),
            Rule::Every => {
                let all_found = mark
                    .terms
                    .iter()
                    .all(|(_, text)| !doc.positions(mark.field, text).is_empty());
                if all_found {
                    spans.extend(term_spans(doc, mark.field, &mark.terms));
                }
            }
        }
    }
    let spans = merged(spans);
    if spans.is_empty() {
        return None;
    }
    let mut out =
        String::with_capacity(content.len().saturating_add(spans.len().saturating_mul(13)));
    let mut at = 0;
    for (start, end) in spans {
        out.push_str(content.get(at..start)?);
        out.push_str(MARK_OPEN);
        out.push_str(content.get(start..end)?);
        out.push_str(MARK_CLOSE);
        at = end;
    }
    out.push_str(content.get(at..)?);
    Some(out)
}

#[cfg(test)]
mod tests {
    use qafiyah_search::{Analysis, Analyzed, NoDictionary, poems_schema};

    use super::*;

    struct AnalyzedText {
        analysis: Analysis,
        content: String,
        spans: Vec<(usize, usize)>,
    }

    impl DocTerms for AnalyzedText {
        fn positions(&self, field: TextField, term: &str) -> Vec<u32> {
            let Analyzed::Text(analyzer) = field.analyzed else {
                return Vec::new();
            };
            self.analysis
                .analyze(analyzer, &self.content, &NoDictionary)
                .into_iter()
                .filter(|token| token.text == term)
                .filter_map(|token| u32::try_from(token.position).ok())
                .collect()
        }

        fn spans(&self, _field: TextField) -> &[(usize, usize)] {
            &self.spans
        }
    }

    fn marked(content: &str, marks: &[Mark]) -> Option<String> {
        let analysis = Analysis::load().expect("analysis");
        let spans = analysis.token_spans(qafiyah_search::Analyzer::Normalized, content);
        let doc = AnalyzedText {
            analysis,
            content: content.to_string(),
            spans,
        };
        highlight(content, marks, &doc)
    }

    fn terms(words: &[&str]) -> Vec<(usize, String)> {
        words
            .iter()
            .enumerate()
            .map(|(position, word)| (position, (*word).to_string()))
            .collect()
    }

    #[test]
    fn a_phrase_is_marked_as_one_span_even_across_a_verse() {
        let (_, f) = poems_schema();
        assert_eq!(
            marked(
                "قفا نبك\nمن ذكرى",
                &[Mark::phrase(f.content, terms(&["نبك", "من"]))]
            ),
            Some("قفا <mark>نبك\nمن</mark> ذكرى".into())
        );
    }

    #[test]
    fn every_word_is_marked_only_when_all_are_present() {
        let (_, f) = poems_schema();
        assert_eq!(
            marked(
                "قفا نبك",
                &[Mark::every(f.content, terms(&["قفا", "حبيب"]))]
            ),
            None
        );
        assert_eq!(
            marked("قفا نبك قفا", &[Mark::any(f.content, terms(&["قفا"]))]),
            Some("<mark>قفا</mark> نبك <mark>قفا</mark>".into())
        );
    }

    #[test]
    fn a_word_inside_a_marked_phrase_does_not_split_the_mark() {
        let (_, f) = poems_schema();
        assert_eq!(
            marked(
                "قفا نبك من",
                &[
                    Mark::phrase(f.content, terms(&["قفا", "نبك"])),
                    Mark::any(f.content, terms(&["نبك"])),
                ]
            ),
            Some("<mark>قفا نبك</mark> من".into())
        );
    }
}
