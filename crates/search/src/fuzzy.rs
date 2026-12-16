use std::collections::HashSet;

use levenshtein_automata::{DFA, Distance, LevenshteinAutomatonBuilder, SINK_STATE};
use tantivy::schema::Field;
use tantivy::{Searcher, Term};
use tantivy_fst::Automaton;

struct Dfa(DFA);

impl Automaton for Dfa {
    type State = u32;

    fn start(&self) -> u32 {
        self.0.initial_state()
    }

    fn is_match(&self, state: &u32) -> bool {
        matches!(self.0.distance(*state), Distance::Exact(_))
    }

    fn can_match(&self, state: &u32) -> bool {
        *state != SINK_STATE
    }

    fn accept(&self, state: &u32, byte: u8) -> u32 {
        self.0.transition(*state, byte)
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Similar {
    pub term: Term,
    pub similarity: f32,
}

pub fn auto_distance(word: &str, low: usize, high: usize) -> u8 {
    let letters = word.chars().count();
    if letters < low {
        0
    } else if letters < high {
        1
    } else {
        2
    }
}

fn similarity(distance: u8, word: &str, term: &str) -> f32 {
    let shorter = word.chars().count().min(term.chars().count()).max(1);
    let shorter = u16::try_from(shorter).unwrap_or(u16::MAX);
    1.0 - f32::from(distance) / f32::from(shorter)
}

pub fn most_similar(mut similar: Vec<Similar>, kept: usize) -> Vec<Similar> {
    similar.sort_by(|a, b| {
        b.similarity.total_cmp(&a.similarity).then_with(|| {
            a.term
                .serialized_value_bytes()
                .cmp(b.term.serialized_value_bytes())
        })
    });
    similar.truncate(kept);
    similar
}

pub fn similar_terms(
    searcher: &Searcher,
    field: Field,
    word: &str,
    distance: u8,
    prefix_letters: usize,
) -> Vec<Similar> {
    let prefix: String = word.chars().take(prefix_letters).collect();
    let builder = LevenshteinAutomatonBuilder::new(distance, true);
    let mut found: Vec<Similar> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for segment in searcher.segment_readers() {
        let Ok(inverted) = segment.inverted_index(field) else {
            continue;
        };
        let dfa = builder.build_dfa(word);
        let mut stream = match inverted.terms().search(Dfa(dfa)).into_stream() {
            Ok(stream) => stream,
            Err(_) => continue,
        };
        let check = builder.build_dfa(word);
        while stream.advance() {
            let Ok(text) = std::str::from_utf8(stream.key()) else {
                continue;
            };
            if !text.starts_with(&prefix) {
                continue;
            }
            let Distance::Exact(edits) = check.eval(text) else {
                continue;
            };
            if seen.insert(text.to_owned()) {
                found.push(Similar {
                    term: Term::from_field_text(field, text),
                    similarity: similarity(edits, word, text),
                });
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_most_similar_terms_are_kept_with_ties_in_term_order() {
        let field = Field::from_field_id(0);
        let similar = |text: &str, similarity: f32| Similar {
            term: Term::from_field_text(field, text),
            similarity,
        };
        let kept = most_similar(
            vec![
                similar("c", 0.5),
                similar("b", 0.5),
                similar("a", 1.0),
                similar("d", 0.25),
            ],
            2,
        );
        assert_eq!(kept, vec![similar("a", 1.0), similar("b", 0.5)]);
    }

    #[test]
    fn the_allowed_edits_grow_with_the_word_as_auto_4_7_says() {
        assert_eq!(auto_distance("abc", 4, 7), 0);
        assert_eq!(auto_distance("abcd", 4, 7), 1);
        assert_eq!(auto_distance("abcdef", 4, 7), 1);
        assert_eq!(auto_distance("abcdefg", 4, 7), 2);
        assert_eq!(auto_distance("abcde", 3, 6), 1);
    }

    #[test]
    fn a_term_one_edit_away_from_a_four_letter_word_is_three_quarters_similar() {
        assert!((similarity(1, "abcd", "abcde") - 0.75).abs() < f32::EPSILON);
        assert!((similarity(0, "abcd", "abcd") - 1.0).abs() < f32::EPSILON);
    }
}
