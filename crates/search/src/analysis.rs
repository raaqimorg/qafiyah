use std::borrow::Cow;
use std::collections::{HashMap, HashSet};

use fancy_regex::Regex;
use serde_json::Value;
use unicode_segmentation::UnicodeSegmentation;

use crate::arabic;
use crate::dictionary::DictionaryStems;
use crate::folding::{self, CharFilter};

const ANALYSIS: &str = include_str!("../analysis.json");
const MAX_TOKEN_CHARACTERS: usize = 255;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Analyzer {
    Normalized,
    ParticlesSplit,
    ParticlesJoined,
    Stemmed,
    HamzaKept,
    HamzaSpelled,
    NameNormalized,
    NameStemmed,
    NameAutocomplete,
    EnglishStemmed,
    EnglishPlain,
    EnglishAutocomplete,
}

impl Analyzer {
    pub const ALL: [Self; 12] = [
        Self::Normalized,
        Self::ParticlesSplit,
        Self::ParticlesJoined,
        Self::Stemmed,
        Self::HamzaKept,
        Self::HamzaSpelled,
        Self::NameNormalized,
        Self::NameStemmed,
        Self::NameAutocomplete,
        Self::EnglishStemmed,
        Self::EnglishPlain,
        Self::EnglishAutocomplete,
    ];

    fn name(self) -> &'static str {
        match self {
            Self::Normalized => "arabic_normalized",
            Self::ParticlesSplit => "arabic_particles_split",
            Self::ParticlesJoined => "arabic_particles_joined",
            Self::Stemmed => "arabic_stemmed",
            Self::HamzaKept => "arabic_hamza_kept",
            Self::HamzaSpelled => "arabic_hamza_spelled",
            Self::NameNormalized => "arabic_name_normalized",
            Self::NameStemmed => "arabic_name_stemmed",
            Self::NameAutocomplete => "arabic_name_autocomplete",
            Self::EnglishStemmed => "english_stemmed",
            Self::EnglishPlain => "english_plain",
            Self::EnglishAutocomplete => "english_autocomplete",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Normalizer {
    Exact,
    Compact,
}

impl Normalizer {
    fn name(self) -> &'static str {
        match self {
            Self::Exact => "arabic_exact",
            Self::Compact => "arabic_compact",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Token {
    pub text: String,
    pub position: usize,
    pub start_byte: usize,
    pub end_byte: usize,
}

enum TokenFilter {
    Lowercase,
    DecimalDigit,
    ArabicNormalization,
    Dictionary,
    PatternReplace { regex: Regex, replacement: String },
    StemOverride(HashMap<String, String>),
    Stop(HashSet<String>),
    ArabicStem,
    EnglishStem(frostem::Stemmer),
    RemoveDuplicates,
    Synonyms(HashMap<String, Vec<String>>),
    EdgeNgram { min: usize, max: usize },
}

struct Chain {
    char_filters: Vec<CharFilter>,
    filters: Vec<TokenFilter>,
}

pub struct Analysis {
    analyzers: HashMap<Analyzer, Chain>,
    normalizers: HashMap<Normalizer, Chain>,
}

#[derive(Clone)]
struct Working {
    text: String,
    position: usize,
    start_byte: usize,
    end_byte: usize,
    is_protected_from_stemming: bool,
}

static NULL: Value = Value::Null;

fn at<'a>(value: &'a Value, key: &str) -> &'a Value {
    value.get(key).unwrap_or(&NULL)
}

fn strings(value: &Value) -> Vec<String> {
    value
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default()
}

fn text_of<'a>(value: &'a Value, key: &str, owner: &str) -> Result<&'a str, String> {
    at(value, key)
        .as_str()
        .ok_or_else(|| format!("{owner} has no {key}"))
}

fn pattern(source: &str, owner: &str) -> Result<Regex, String> {
    Regex::new(&folding::java_pattern(source)).map_err(|error| format!("{owner}: {error}"))
}

pub fn letter_folding_rules() -> Result<Vec<(String, String)>, String> {
    let analysis: Value = serde_json::from_str(ANALYSIS).map_err(|e| e.to_string())?;
    strings(at(
        at(at(&analysis, "char_filter"), "arabic_letter_folding"),
        "mappings",
    ))
    .into_iter()
    .map(|rule| {
        rule.split_once(" => ")
            .filter(|(from, _)| !from.is_empty())
            .map(|(from, to)| (from.to_owned(), to.to_owned()))
            .ok_or_else(|| format!("arabic_letter_folding: rule {rule:?}"))
    })
    .collect()
}

fn char_filter(name: &str, definitions: &Value) -> Result<CharFilter, String> {
    let definition = at(definitions, name);
    match at(definition, "type").as_str() {
        Some("mapping") => {
            let mut mappings = Vec::new();
            for rule in strings(at(definition, "mappings")) {
                let (from, to) = rule
                    .split_once(" => ")
                    .ok_or_else(|| format!("{name}: rule {rule:?}"))?;
                let mut letters = from.chars();
                let (Some(letter), None) = (letters.next(), letters.next()) else {
                    return Err(format!("{name}: {from:?} is not one letter"));
                };
                mappings.push((letter, to.to_owned()));
            }
            Ok(CharFilter::Mapping(mappings))
        }
        Some("pattern_replace") => Ok(CharFilter::PatternReplace {
            regex: pattern(text_of(definition, "pattern", name)?, name)?,
            replacement: text_of(definition, "replacement", name)?.to_owned(),
        }),
        other => Err(format!("char filter {name} has the unknown type {other:?}")),
    }
}

fn token_filter(name: &str, definitions: &Value) -> Result<TokenFilter, String> {
    match name {
        "lowercase" => return Ok(TokenFilter::Lowercase),
        "decimal_digit" => return Ok(TokenFilter::DecimalDigit),
        "arabic_normalization" => return Ok(TokenFilter::ArabicNormalization),
        "remove_duplicates" => return Ok(TokenFilter::RemoveDuplicates),
        _ => {}
    }
    let definition = at(definitions, name);
    match at(definition, "type").as_str() {
        Some("hunspell") => Ok(TokenFilter::Dictionary),
        Some("stop") => Ok(TokenFilter::Stop(arabic::stopwords())),
        Some("stemmer") => match at(definition, "language").as_str() {
            Some("arabic") => Ok(TokenFilter::ArabicStem),
            Some("english") => Ok(TokenFilter::EnglishStem(frostem::Stemmer::new(
                frostem::Algorithm::English,
            ))),
            other => Err(format!("{name} has the unknown language {other:?}")),
        },
        Some("pattern_replace") => Ok(TokenFilter::PatternReplace {
            regex: pattern(text_of(definition, "pattern", name)?, name)?,
            replacement: text_of(definition, "replacement", name)?.to_owned(),
        }),
        Some("stemmer_override") => {
            let mut overrides = HashMap::new();
            for rule in strings(at(definition, "rules")) {
                let (words, target) = rule
                    .split_once(" => ")
                    .ok_or_else(|| format!("{name}: rule {rule:?}"))?;
                for word in words.split(',') {
                    overrides.insert(word.trim().to_owned(), target.trim().to_owned());
                }
            }
            Ok(TokenFilter::StemOverride(overrides))
        }
        Some("synonym") => {
            let mut groups = HashMap::new();
            for rule in strings(at(definition, "synonyms")) {
                let members: Vec<String> = rule
                    .split(',')
                    .map(|member| member.trim().to_owned())
                    .collect();
                for member in &members {
                    let mut group = vec![member.clone()];
                    group.extend(members.iter().filter(|other| *other != member).cloned());
                    groups.insert(member.clone(), group);
                }
            }
            Ok(TokenFilter::Synonyms(groups))
        }
        Some("edge_ngram") => {
            let size = |key: &str| {
                at(definition, key)
                    .as_u64()
                    .and_then(|value| usize::try_from(value).ok())
                    .ok_or_else(|| format!("{name} has no {key}"))
            };
            Ok(TokenFilter::EdgeNgram {
                min: size("min_gram")?,
                max: size("max_gram")?,
            })
        }
        other => Err(format!("filter {name} has the unknown type {other:?}")),
    }
}

fn chain(definition: &Value, analysis: &Value, owner: &str) -> Result<Chain, String> {
    let char_filters = strings(at(definition, "char_filter"))
        .iter()
        .map(|name| char_filter(name, at(analysis, "char_filter")))
        .collect::<Result<Vec<_>, _>>()?;
    let filters = strings(at(definition, "filter"))
        .iter()
        .map(|name| token_filter(name, at(analysis, "filter")))
        .collect::<Result<Vec<_>, _>>()?;
    if char_filters.is_empty() && filters.is_empty() {
        return Err(format!("{owner} is not defined"));
    }
    Ok(Chain {
        char_filters,
        filters,
    })
}

fn is_combining_mark(letter: char) -> bool {
    matches!(
        letter,
        '\u{0300}'..='\u{036F}'
            | '\u{0483}'..='\u{0489}'
            | '\u{0591}'..='\u{05BD}'
            | '\u{0610}'..='\u{061A}'
            | '\u{064B}'..='\u{065F}'
            | '\u{0670}'
            | '\u{06D6}'..='\u{06DC}'
            | '\u{06DF}'..='\u{06E4}'
            | '\u{06E7}'..='\u{06E8}'
            | '\u{06EA}'..='\u{06ED}'
            | '\u{08D3}'..='\u{08FF}'
            | '\u{1AB0}'..='\u{1AFF}'
            | '\u{1DC0}'..='\u{1DFF}'
            | '\u{20D0}'..='\u{20FF}'
            | '\u{FE20}'..='\u{FE2F}'
    )
}

fn is_word_letter(letter: char) -> bool {
    (letter.is_alphabetic() && !is_combining_mark(letter)) || arabic::is_decimal_digit(letter)
}

fn is_word(segment: &str) -> bool {
    segment
        .chars()
        .next()
        .is_some_and(|first| !first.is_whitespace() && !is_combining_mark(first))
        && segment.chars().any(is_word_letter)
}

fn byte_offsets(text: &str) -> Vec<usize> {
    let mut offsets: Vec<usize> = text.char_indices().map(|(at, _)| at).collect();
    offsets.push(text.len());
    offsets
}

fn replace_all(regex: &Regex, text: &str, replacement: &str) -> String {
    regex
        .try_replacen(text, 0, replacement)
        .map_or_else(|_| text.to_owned(), Cow::into_owned)
}

impl Analysis {
    pub fn load() -> Result<Self, String> {
        let analysis: Value =
            serde_json::from_str(ANALYSIS).map_err(|error| format!("analysis.json: {error}"))?;
        let mut analyzers = HashMap::new();
        for analyzer in Analyzer::ALL {
            let definition = at(at(&analysis, "analyzer"), analyzer.name());
            if at(definition, "tokenizer").as_str() != Some("standard") {
                return Err(format!(
                    "{} must use the standard tokenizer",
                    analyzer.name()
                ));
            }
            analyzers.insert(analyzer, chain(definition, &analysis, analyzer.name())?);
        }
        let mut normalizers = HashMap::new();
        for normalizer in [Normalizer::Exact, Normalizer::Compact] {
            let definition = at(at(&analysis, "normalizer"), normalizer.name());
            normalizers.insert(normalizer, chain(definition, &analysis, normalizer.name())?);
        }
        Ok(Self {
            analyzers,
            normalizers,
        })
    }

    fn tokenize(chain: &Chain, text: &str) -> Vec<Working> {
        let filters: Vec<&CharFilter> = chain.char_filters.iter().collect();
        let filtered = folding::apply(&filters, text);
        let original = byte_offsets(text);
        let filtered_text: String = filtered.characters.iter().collect();
        let to_byte = |character: usize| -> usize {
            let corrected = filtered.original_offset(character);
            original.get(corrected).copied().unwrap_or(text.len())
        };
        let mut tokens = Vec::new();
        let mut character_cursor = 0_usize;
        for (_, segment) in filtered_text.split_word_bound_indices() {
            let first = character_cursor;
            character_cursor = character_cursor.saturating_add(segment.chars().count());
            if !is_word(segment) {
                continue;
            }
            let characters: Vec<char> = segment.chars().collect();
            for (index, piece) in characters.chunks(MAX_TOKEN_CHARACTERS).enumerate() {
                let start = first.saturating_add(index.saturating_mul(MAX_TOKEN_CHARACTERS));
                let end = start.saturating_add(piece.len());
                tokens.push(Working {
                    text: piece.iter().collect(),
                    position: tokens.len(),
                    start_byte: to_byte(start),
                    end_byte: to_byte(end),
                    is_protected_from_stemming: false,
                });
            }
        }
        tokens
    }

    fn filter(
        filter: &TokenFilter,
        tokens: Vec<Working>,
        stems: &dyn DictionaryStems,
    ) -> Vec<Working> {
        let mut out = Vec::with_capacity(tokens.len());
        for mut token in tokens {
            match filter {
                TokenFilter::Lowercase => token.text = arabic::lowercase(&token.text),
                TokenFilter::DecimalDigit => token.text = arabic::ascii_digits(&token.text),
                TokenFilter::ArabicNormalization => {
                    token.text = arabic::normalize_letters(&token.text)
                }
                TokenFilter::Dictionary => {
                    if let Some(stem) = stems.longest_stem(&token.text) {
                        token.text = stem;
                    }
                }
                TokenFilter::PatternReplace { regex, replacement } => {
                    token.text = replace_all(regex, &token.text, replacement);
                }
                TokenFilter::StemOverride(overrides) => {
                    if let Some(target) = overrides.get(&token.text) {
                        token.text.clone_from(target);
                        token.is_protected_from_stemming = true;
                    }
                }
                TokenFilter::Stop(words) => {
                    if words.contains(&token.text) {
                        continue;
                    }
                }
                TokenFilter::ArabicStem => {
                    if !token.is_protected_from_stemming {
                        token.text = arabic::light_stem(&token.text);
                    }
                }
                TokenFilter::EnglishStem(stemmer) => {
                    if !token.is_protected_from_stemming {
                        token.text = stemmer.stem(&token.text).into_owned();
                    }
                }
                TokenFilter::RemoveDuplicates => {
                    let seen = out
                        .iter()
                        .rev()
                        .take_while(|kept: &&Working| kept.position == token.position);
                    if seen.into_iter().any(|kept| kept.text == token.text) {
                        continue;
                    }
                }
                TokenFilter::Synonyms(groups) => {
                    if let Some(group) = groups.get(&token.text) {
                        for member in group {
                            out.push(Working {
                                text: member.clone(),
                                ..token.clone()
                            });
                        }
                        continue;
                    }
                }
                TokenFilter::EdgeNgram { min, max } => {
                    let characters: Vec<char> = token.text.chars().collect();
                    let longest = characters.len().min(*max);
                    for size in *min..=longest {
                        out.push(Working {
                            text: characters.iter().take(size).collect(),
                            position: token.position,
                            start_byte: token.start_byte,
                            end_byte: token.end_byte,
                            is_protected_from_stemming: token.is_protected_from_stemming,
                        });
                    }
                    continue;
                }
            }
            out.push(token);
        }
        out
    }

    pub fn analyze(
        &self,
        analyzer: Analyzer,
        text: &str,
        stems: &dyn DictionaryStems,
    ) -> Vec<Token> {
        self.analyze_with_spans(analyzer, text, stems).0
    }

    pub fn analyze_with_spans(
        &self,
        analyzer: Analyzer,
        text: &str,
        stems: &dyn DictionaryStems,
    ) -> (Vec<Token>, Vec<(usize, usize)>) {
        let Some(chain) = self.analyzers.get(&analyzer) else {
            return (Vec::new(), Vec::new());
        };
        let mut tokens = Self::tokenize(chain, text);
        let spans = tokens
            .iter()
            .map(|token| (token.start_byte, token.end_byte))
            .collect();
        for filter in &chain.filters {
            tokens = Self::filter(filter, tokens, stems);
        }
        let tokens = tokens
            .into_iter()
            .map(|token| Token {
                text: token.text,
                position: token.position,
                start_byte: token.start_byte,
                end_byte: token.end_byte,
            })
            .collect();
        (tokens, spans)
    }

    pub fn token_spans(&self, analyzer: Analyzer, text: &str) -> Vec<(usize, usize)> {
        self.analyzers
            .get(&analyzer)
            .map(|chain| {
                Self::tokenize(chain, text)
                    .into_iter()
                    .map(|token| (token.start_byte, token.end_byte))
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn normalize(&self, normalizer: Normalizer, text: &str) -> String {
        let Some(chain) = self.normalizers.get(&normalizer) else {
            return text.to_owned();
        };
        let filters: Vec<&CharFilter> = chain.char_filters.iter().collect();
        let filtered: String = folding::apply(&filters, text)
            .characters
            .into_iter()
            .collect();
        let token = Working {
            text: filtered,
            position: 0,
            start_byte: 0,
            end_byte: 0,
            is_protected_from_stemming: false,
        };
        let mut tokens = vec![token];
        for filter in &chain.filters {
            tokens = Self::filter(filter, tokens, &crate::dictionary::NoDictionary);
        }
        tokens.into_iter().map(|token| token.text).collect()
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;
    use std::path::Path;

    use serde::Deserialize;

    use super::*;
    use crate::dictionary::{Dictionary, NoDictionary};

    #[test]
    fn a_pattern_that_passes_its_backtrack_limit_keeps_the_token_unchanged() {
        let regex = fancy_regex::RegexBuilder::new("(?=(a+)+b)a")
            .backtrack_limit(10)
            .build()
            .expect("a regex");
        let text = "aaaaaaaaaaaaaaaaaaaaaaaac";
        assert!(regex.try_replacen(text, 0, "x").is_err());
        assert_eq!(replace_all(&regex, text, "x"), text);
    }

    #[derive(Deserialize)]
    struct Vector {
        analyzer: String,
        text: String,
        tokens: Vec<(String, usize, usize, usize)>,
    }

    fn dictionary() -> Dictionary {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("hunspell/ar");
        Dictionary::open(&dir, 2, 10_000).expect("the Ayaspell dictionary")
    }

    fn byte_offset(text: &str, utf16_offset: usize) -> usize {
        let mut units = 0;
        for (at, letter) in text.char_indices() {
            if units >= utf16_offset {
                return at;
            }
            units = units.saturating_add(letter.len_utf16());
        }
        text.len()
    }

    fn expected(vector: &Vector) -> BTreeSet<(String, usize, usize, usize)> {
        vector
            .tokens
            .iter()
            .map(|(token, position, start, end)| {
                (
                    token.clone(),
                    *position,
                    byte_offset(&vector.text, *start),
                    byte_offset(&vector.text, *end),
                )
            })
            .collect()
    }

    fn analyzer_named(name: &str) -> Option<Analyzer> {
        Some(match name {
            "arabic_normalized" => Analyzer::Normalized,
            "arabic_particles_split" => Analyzer::ParticlesSplit,
            "arabic_particles_joined" => Analyzer::ParticlesJoined,
            "arabic_stemmed" => Analyzer::Stemmed,
            "arabic_hamza_kept" => Analyzer::HamzaKept,
            "arabic_hamza_spelled" => Analyzer::HamzaSpelled,
            "arabic_name_normalized" => Analyzer::NameNormalized,
            "arabic_name_stemmed" => Analyzer::NameStemmed,
            "arabic_name_autocomplete" => Analyzer::NameAutocomplete,
            _ => return None,
        })
    }

    #[test]
    fn name_analyzers_give_the_tokens_of_elasticsearch_in_order_with_duplicates() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("analysis.vectors.json");
        let vectors: Vec<Vector> =
            serde_json::from_str(&std::fs::read_to_string(path).expect("vectors"))
                .expect("vectors parse");
        let analysis = Analysis::load().expect("analysis");
        let stems = dictionary();
        let mut checked = 0_usize;
        let mut differing = Vec::new();
        for vector in &vectors {
            let named = vector.analyzer.starts_with("arabic_name")
                || vector.analyzer == "arabic_name_autocomplete";
            let Some(analyzer) = analyzer_named(&vector.analyzer).filter(|_| named) else {
                continue;
            };
            checked = checked.saturating_add(1);
            let found: Vec<(String, usize)> = analysis
                .analyze(analyzer, &vector.text, &stems)
                .into_iter()
                .map(|token| (token.text, token.position))
                .collect();
            let wanted: Vec<(String, usize)> = vector
                .tokens
                .iter()
                .map(|(token, position, ..)| (token.clone(), *position))
                .collect();
            if found != wanted {
                differing.push(vector.text.clone());
            }
        }
        assert!(checked > 0);
        assert_eq!(
            differing.len(),
            0,
            "{} of {checked}: {:?}",
            differing.len(),
            differing.iter().take(5).collect::<Vec<_>>()
        );
    }

    #[test]
    fn every_analyzer_and_normalizer_gives_the_tokens_that_elasticsearch_gave() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("analysis.vectors.json");
        let vectors: Vec<Vector> =
            serde_json::from_str(&std::fs::read_to_string(path).expect("vectors"))
                .expect("vectors parse");
        let analysis = Analysis::load().expect("analysis");
        let stems = dictionary();
        let mut differing = Vec::new();
        for vector in &vectors {
            let found: BTreeSet<(String, usize, usize, usize)> =
                match analyzer_named(&vector.analyzer) {
                    Some(analyzer) => analysis
                        .analyze(analyzer, &vector.text, &stems)
                        .into_iter()
                        .map(|token| (token.text, token.position, token.start_byte, token.end_byte))
                        .collect(),
                    None => {
                        let normalizer = if vector.analyzer == "arabic_exact" {
                            Normalizer::Exact
                        } else {
                            Normalizer::Compact
                        };
                        let text = analysis.normalize(normalizer, &vector.text);
                        vector
                            .tokens
                            .first()
                            .map(|(_, position, start, end)| {
                                (
                                    text,
                                    *position,
                                    byte_offset(&vector.text, *start),
                                    byte_offset(&vector.text, *end),
                                )
                            })
                            .into_iter()
                            .collect()
                    }
                };
            let wanted = expected(vector);
            let matches = if vector.analyzer == "arabic_name_autocomplete" {
                let raw: BTreeSet<(String, usize, usize, usize)> = vector
                    .tokens
                    .iter()
                    .map(|(token, position, start, end)| {
                        (
                            token.clone(),
                            *position,
                            byte_offset(&vector.text, *start),
                            byte_offset(&vector.text, *end),
                        )
                    })
                    .collect();
                let positions = |set: &BTreeSet<(String, usize, usize, usize)>| -> BTreeSet<usize> {
                    set.iter().map(|token| token.1).collect()
                };
                found.is_subset(&raw) && positions(&found) == positions(&raw)
            } else {
                found == wanted
            };
            if !matches {
                differing.push(format!(
                    "{} {:?}\n  es:   {:?}\n  ours: {:?}",
                    vector.analyzer, vector.text, wanted, found
                ));
            }
        }
        assert!(
            differing.is_empty(),
            "{} of {} vectors differ, first:\n{}",
            differing.len(),
            vectors.len(),
            differing
                .iter()
                .take(8)
                .cloned()
                .collect::<Vec<_>>()
                .join("\n")
        );
    }

    #[test]
    fn the_folding_rules_are_the_letter_folding_mappings_split_at_their_arrow() {
        let rules = letter_folding_rules().expect("the folding rules");
        assert_eq!(rules.len(), 27);
        assert_eq!(rules.first(), Some(&("أ".to_owned(), "ا".to_owned())));
    }

    #[test]
    fn a_deleted_letter_keeps_the_offsets_of_the_original_text() {
        let analysis = Analysis::load().expect("analysis");
        let text = "قـلـب حب";
        let tokens = analysis.analyze(Analyzer::Normalized, text, &NoDictionary);
        assert_eq!(tokens.first().map(|token| token.text.as_str()), Some("قلب"));
        let second = tokens.get(1).expect("a second word");
        assert_eq!(text.get(second.start_byte..second.end_byte), Some("حب"));
    }

    #[test]
    fn a_removed_stopword_leaves_its_position_empty() {
        let analysis = Analysis::load().expect("analysis");
        let tokens = analysis.analyze(Analyzer::Stemmed, "قفا نبك من ذكرى", &NoDictionary);
        let positions: Vec<usize> = tokens.iter().map(|token| token.position).collect();
        assert_eq!(positions, vec![0, 1, 3]);
    }

    #[test]
    fn an_underscore_joins_words_and_a_superscript_digit_is_no_word() {
        let analysis = Analysis::load().expect("analysis");
        let texts = |text: &str| -> Vec<String> {
            analysis
                .analyze(Analyzer::Normalized, text, &NoDictionary)
                .into_iter()
                .map(|token| token.text)
                .collect()
        };
        assert_eq!(texts("_قلبي"), vec!["_قلبي"]);
        assert_eq!(texts("تهتها²"), vec!["تهتها"]);
    }

    #[test]
    fn a_text_of_only_punctuation_has_no_tokens() {
        let analysis = Analysis::load().expect("analysis");
        assert!(
            analysis
                .analyze(Analyzer::Normalized, "... ؟ ،", &NoDictionary)
                .is_empty()
        );
    }

    #[test]
    fn the_english_analyzer_lowercases_and_stems_english_words() {
        let analysis = Analysis::load().expect("analysis");
        let texts = |analyzer: Analyzer, text: &str| -> Vec<String> {
            analysis
                .analyze(analyzer, text, &NoDictionary)
                .into_iter()
                .map(|token| token.text)
                .collect()
        };
        assert_eq!(
            texts(
                Analyzer::EnglishStemmed,
                "Weeping for the Ruins of her Homes"
            ),
            vec!["weep", "for", "the", "ruin", "of", "her", "home"]
        );
        assert_eq!(
            texts(Analyzer::EnglishAutocomplete, "Imru' al-Qais"),
            vec!["im", "imr", "imru", "al", "qa", "qai", "qais"]
        );
        assert_eq!(
            texts(Analyzer::EnglishPlain, "Imru' al-Qais"),
            vec!["imru", "al", "qais"]
        );
    }

    #[test]
    fn the_english_analyzers_read_arabic_indic_digits_as_ascii_digits() {
        let analysis = Analysis::load().expect("analysis");
        for analyzer in [
            Analyzer::EnglishStemmed,
            Analyzer::EnglishPlain,
            Analyzer::EnglishAutocomplete,
        ] {
            let texts = |text: &str| -> Vec<String> {
                analysis
                    .analyze(analyzer, text, &NoDictionary)
                    .into_iter()
                    .map(|token| token.text)
                    .collect()
            };
            assert_eq!(texts("page ٣٣"), texts("page 33"));
        }
    }
}
