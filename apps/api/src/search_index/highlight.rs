use qafiyah_search::{Analysis, Analyzed, Analyzer, DictionaryStems, TextField, Token};

const OPEN: &str = "<mark>";
const CLOSE: &str = "</mark>";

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

fn phrase_spans(tokens: &[Token], terms: &[(usize, String)]) -> Vec<(usize, usize)> {
    let mut wanted: Vec<(usize, &str)> = Vec::new();
    for (position, text) in terms {
        if wanted.iter().all(|(seen, _)| seen != position) {
            wanted.push((*position, text.as_str()));
        }
    }
    let Some((first_position, first_text)) = wanted.first().copied() else {
        return Vec::new();
    };
    let mut spans = Vec::new();
    for start in tokens.iter().filter(|token| token.text == first_text) {
        let mut span = (start.start, start.end);
        let found = wanted.iter().all(|(position, text)| {
            let at = start
                .position
                .saturating_add(position.saturating_sub(first_position));
            tokens
                .iter()
                .find(|token| token.position == at && token.text == *text)
                .is_some_and(|token| {
                    span = (span.0.min(token.start), span.1.max(token.end));
                    true
                })
        });
        if found {
            spans.push(span);
        }
    }
    spans
}

fn term_spans(tokens: &[Token], terms: &[(usize, String)]) -> Vec<(usize, usize)> {
    tokens
        .iter()
        .filter(|token| terms.iter().any(|(_, text)| *text == token.text))
        .map(|token| (token.start, token.end))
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

pub(crate) fn highlight(
    content: &str,
    marks: &[Mark],
    analysis: &Analysis,
    stems: &dyn DictionaryStems,
) -> Option<String> {
    let mut analyzed: Vec<(Analyzer, Vec<Token>)> = Vec::new();
    let mut spans = Vec::new();
    for mark in marks {
        let Analyzed::Text(analyzer) = mark.field.analyzed else {
            continue;
        };
        if mark.terms.is_empty() {
            continue;
        }
        if analyzed.iter().all(|(seen, _)| *seen != analyzer) {
            analyzed.push((analyzer, analysis.analyze(analyzer, content, stems)));
        }
        let Some((_, tokens)) = analyzed.iter().find(|(seen, _)| *seen == analyzer) else {
            continue;
        };
        match mark.rule {
            Rule::Phrase => spans.extend(phrase_spans(tokens, &mark.terms)),
            Rule::Any => spans.extend(term_spans(tokens, &mark.terms)),
            Rule::Every => {
                let all_found = mark
                    .terms
                    .iter()
                    .all(|(_, text)| tokens.iter().any(|token| token.text == *text));
                if all_found {
                    spans.extend(term_spans(tokens, &mark.terms));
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
        out.push_str(OPEN);
        out.push_str(content.get(start..end)?);
        out.push_str(CLOSE);
        at = end;
    }
    out.push_str(content.get(at..)?);
    Some(out)
}

#[cfg(test)]
mod tests {
    use qafiyah_search::{NoDictionary, poems_schema};

    use super::*;

    fn marked(content: &str, marks: &[Mark]) -> Option<String> {
        let analysis = Analysis::load().expect("analysis");
        highlight(content, marks, &analysis, &NoDictionary)
    }

    fn terms(words: &[&str]) -> Vec<(usize, String)> {
        words
            .iter()
            .enumerate()
            .map(|(position, word)| (position, (*word).to_string()))
            .collect()
    }

    #[test]
    fn a_phrase_is_marked_as_one_span_even_across_a_line() {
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
