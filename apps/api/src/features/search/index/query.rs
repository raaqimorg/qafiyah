use std::collections::HashMap;

use qafiyah_search::{
    Analysis, Analyzed, Analyzer, DictionaryStems, PositionCount, TextField, fast_fields,
    most_similar, similar_terms,
};
use tantivy::columnar::Column;
use tantivy::postings::Postings;
use tantivy::query::{
    Bm25StatisticsProvider, Bm25Weight, BooleanQuery, BoostQuery, ConstScoreQuery, ConstScorer,
    DisjunctionMaxQuery, EmptyQuery, EnableScoring, Explanation, Occur, PhrasePrefixQuery,
    PhraseQuery, Query, Scorer, TermQuery, TermSetQuery, Weight,
};
use tantivy::schema::{Field, IndexRecordOption};
use tantivy::{DocId, DocSet, Score, Searcher, SegmentReader, TERMINATED, Term};

pub(crate) type Clause = Box<dyn Query>;

pub(crate) fn boxed(query: impl Query) -> Clause {
    Box::new(query)
}

const SIMILAR_TERMS_KEPT: usize = 50;
const PHRASE_SIMILAR_TERMS_KEPT: usize = 200;
const PHRASE_WORDS_KEPT: usize = 16;

pub(crate) type DocumentCounts = HashMap<Field, u64>;

#[derive(Clone, Copy, Debug)]
pub(crate) enum Words {
    Any,
    All,
    AtLeast(&'static str),
}

pub(crate) fn required(spec: &str, words: usize) -> usize {
    let (threshold, rule) = match spec.split_once('<') {
        Some((threshold, rule)) => (threshold.parse::<usize>().ok(), rule),
        None => (None, spec),
    };
    if threshold.is_some_and(|threshold| words <= threshold) {
        return words;
    }
    let computed = if let Some(percent) = rule.strip_suffix('%') {
        let percent = percent.parse::<i64>().unwrap_or(0);
        let total = i64::try_from(words).unwrap_or(i64::MAX);
        let share = total.saturating_mul(percent.saturating_abs()) / 100;
        if percent < 0 {
            total.saturating_sub(share)
        } else {
            share
        }
    } else {
        let count = rule.parse::<i64>().unwrap_or(0);
        let total = i64::try_from(words).unwrap_or(i64::MAX);
        if count < 0 {
            total.saturating_add(count)
        } else {
            count
        }
    };
    usize::try_from(computed.max(0)).unwrap_or(0).min(words)
}

struct Statistics<'a> {
    searcher: &'a Searcher,
    docs: Option<u64>,
    blend: &'a [Field],
}

impl Bm25StatisticsProvider for Statistics<'_> {
    fn total_num_tokens(&self, field: Field) -> tantivy::Result<u64> {
        self.searcher.total_num_tokens(field)
    }

    fn total_num_docs(&self) -> tantivy::Result<u64> {
        match self.docs {
            Some(docs) => Ok(docs.max(1)),
            None => self.searcher.total_num_docs(),
        }
    }

    fn doc_freq(&self, term: &Term) -> tantivy::Result<u64> {
        let own = self.searcher.doc_freq(term)?;
        let value = term.value();
        let text = value.as_str().unwrap_or_default();
        let mut most = own;
        for field in self.blend {
            most = most.max(
                self.searcher
                    .doc_freq(&Term::from_field_text(*field, text))?,
            );
        }
        Ok(most)
    }
}

#[derive(Debug)]
struct FieldStatistics {
    inner: Clause,
    docs: Option<u64>,
    blend: Vec<Field>,
}

impl Clone for FieldStatistics {
    fn clone(&self) -> Self {
        Self {
            inner: self.inner.box_clone(),
            docs: self.docs,
            blend: self.blend.clone(),
        }
    }
}

impl Query for FieldStatistics {
    fn weight(&self, scoring: EnableScoring<'_>) -> tantivy::Result<Box<dyn Weight>> {
        match scoring {
            EnableScoring::Enabled { searcher, .. } => {
                let statistics = Statistics {
                    searcher,
                    docs: self.docs,
                    blend: &self.blend,
                };
                self.inner
                    .weight(EnableScoring::enabled_from_statistics_provider(
                        &statistics,
                        searcher,
                    ))
            }
            disabled @ EnableScoring::Disabled { .. } => self.inner.weight(disabled),
        }
    }

    fn query_terms<'a>(&'a self, visitor: &mut dyn FnMut(&'a Term, bool)) {
        self.inner.query_terms(visitor);
    }
}

pub(crate) fn constant(query: Clause, score: i64) -> Clause {
    Box::new(ConstScoreQuery::new(
        query,
        to_tantivy_score(tier_score(score)),
    ))
}

pub(crate) fn to_tantivy_score(value: f64) -> Score {
    format!("{value}").parse::<f32>().unwrap_or(0.0)
}

pub(crate) fn to_relevance(value: Score) -> f64 {
    f64::from(value)
}

pub(crate) fn tier_score(value: i64) -> f64 {
    format!("{value}").parse::<f64>().unwrap_or(0.0)
}

pub(crate) fn any(clauses: Vec<Clause>) -> Clause {
    if clauses.is_empty() {
        return Box::new(EmptyQuery);
    }
    Box::new(BooleanQuery::new(
        clauses
            .into_iter()
            .map(|clause| (Occur::Should, clause))
            .collect(),
    ))
}

pub(crate) fn all(clauses: Vec<Clause>) -> Clause {
    if clauses.is_empty() {
        return Box::new(EmptyQuery);
    }
    Box::new(BooleanQuery::new(
        clauses
            .into_iter()
            .map(|clause| (Occur::Must, clause))
            .collect(),
    ))
}

pub(crate) fn at_least(clauses: Vec<Clause>, count: usize) -> Clause {
    if clauses.is_empty() || count > clauses.len() {
        return Box::new(EmptyQuery);
    }
    let count = count.max(1);
    Box::new(BooleanQuery::with_minimum_required_clauses(
        clauses
            .into_iter()
            .map(|clause| (Occur::Should, clause))
            .collect(),
        count,
    ))
}

pub(crate) fn filtered(filter: Vec<Clause>, should: Vec<Clause>) -> Clause {
    let mut clauses: Vec<(Occur, Clause)> = filter
        .into_iter()
        .map(|clause| (Occur::Must, boxed(ConstScoreQuery::new(clause, 0.0))))
        .collect();
    clauses.extend(should.into_iter().map(|clause| (Occur::Should, clause)));
    Box::new(BooleanQuery::new(clauses))
}

pub(crate) fn best_of(clauses: Vec<Clause>, tie_breaker: f64) -> Clause {
    if clauses.is_empty() {
        return Box::new(EmptyQuery);
    }
    Box::new(DisjunctionMaxQuery::with_tie_breaker(
        clauses,
        to_tantivy_score(tie_breaker),
    ))
}

pub(crate) fn boosted(query: Clause, boost: f64) -> Clause {
    Box::new(BoostQuery::new(query, to_tantivy_score(boost)))
}

pub(crate) fn one_of(field: Field, values: &[String]) -> Clause {
    Box::new(TermSetQuery::new(
        values
            .iter()
            .map(|value| Term::from_field_text(field, value)),
    ))
}

pub(crate) struct QueryBuilder<'a> {
    pub analysis: &'a Analysis,
    pub stems: &'a dyn DictionaryStems,
    pub searcher: &'a Searcher,
    pub docs: &'a DocumentCounts,
    pub position_counts: &'a [PositionCount],
}

impl QueryBuilder<'_> {
    pub(crate) fn tokens(&self, analyzer: Analyzer, query: &str) -> Vec<(usize, String)> {
        self.analysis
            .analyze(analyzer, query, self.stems)
            .into_iter()
            .map(|token| (token.position, token.text))
            .collect()
    }

    fn search_analyzer(field: TextField) -> Option<Analyzer> {
        match field.analyzed {
            Analyzed::Text(Analyzer::NameAutocomplete) => Some(Analyzer::NameNormalized),
            Analyzed::Text(Analyzer::EnglishAutocomplete) => Some(Analyzer::EnglishPlain),
            Analyzed::Text(analyzer) => Some(analyzer),
            Analyzed::WholeValue(_) => None,
        }
    }

    fn statistics(&self, field: Field, inner: Clause, blend: &[Field]) -> Clause {
        Box::new(FieldStatistics {
            inner,
            docs: self.docs.get(&field).copied(),
            blend: blend.to_vec(),
        })
    }

    fn position_count_field(&self, field: Field) -> Option<Field> {
        self.position_counts
            .iter()
            .find(|position_count| position_count.text.field == field)
            .map(|position_count| position_count.count)
    }

    fn alternatives_by_position(
        &self,
        analyzer: Analyzer,
        query: &str,
    ) -> Vec<(usize, Vec<String>)> {
        let mut slots: Vec<(usize, Vec<String>)> = Vec::new();
        for (position, text) in self.tokens(analyzer, query) {
            match slots.last_mut() {
                Some((last, texts)) if *last == position => texts.push(text),
                _ => slots.push((position, vec![text])),
            }
        }
        slots
    }

    fn distinct_alternatives(&self, analyzer: Analyzer, query: &str) -> Vec<Vec<String>> {
        let mut distinct: Vec<Vec<String>> = Vec::new();
        for (_, texts) in self.alternatives_by_position(analyzer, query) {
            if !distinct.contains(&texts) {
                distinct.push(texts);
            }
        }
        distinct
    }

    fn distinct_tokens(&self, analyzer: Analyzer, query: &str) -> Vec<String> {
        let mut distinct: Vec<String> = Vec::new();
        for (_, word) in self.tokens(analyzer, query) {
            if !distinct.contains(&word) {
                distinct.push(word);
            }
        }
        distinct
    }

    fn term(&self, field: Field, texts: &[String], blend: &[Field]) -> Clause {
        let terms: Vec<Term> = texts
            .iter()
            .map(|text| Term::from_field_text(field, text))
            .collect();
        let position_count = self.position_count_field(field);
        let inner: Clause = match (terms.as_slice(), position_count) {
            ([term], None) => Box::new(TermQuery::new(term.clone(), IndexRecordOption::WithFreqs)),
            _ => Box::new(Alternatives {
                field,
                slots: vec![(0, terms)],
                position_count,
            }),
        };
        self.statistics(field, inner, blend)
    }

    pub(crate) fn match_words(
        &self,
        field: TextField,
        query: &str,
        words: Words,
        boost: f64,
    ) -> Clause {
        let Some(analyzer) = Self::search_analyzer(field) else {
            return self.whole_value(field, query, boost);
        };
        let clauses: Vec<Clause> = self
            .distinct_alternatives(analyzer, query)
            .into_iter()
            .map(|texts| self.term(field.field, &texts, &[]))
            .collect();
        boosted(Self::combine(clauses, words), boost)
    }

    fn combine(clauses: Vec<Clause>, words: Words) -> Clause {
        let count = clauses.len();
        match words {
            Words::Any => any(clauses),
            Words::All => all(clauses),
            Words::AtLeast(spec) => at_least(clauses, required(spec, count)),
        }
    }

    pub(crate) fn cross_fields(
        &self,
        fields: &[TextField],
        query: &str,
        words: Words,
        boost: f64,
    ) -> Clause {
        let Some(first) = fields.first() else {
            return Box::new(EmptyQuery);
        };
        let Some(analyzer) = Self::search_analyzer(*first) else {
            return Box::new(EmptyQuery);
        };
        let group: Vec<Field> = fields.iter().map(|field| field.field).collect();
        let clauses: Vec<Clause> = self
            .distinct_alternatives(analyzer, query)
            .into_iter()
            .map(|texts| {
                best_of(
                    group
                        .iter()
                        .map(|field| self.term(*field, &texts, &group))
                        .collect(),
                    0.0,
                )
            })
            .collect();
        boosted(Self::combine(clauses, words), boost)
    }

    pub(crate) fn cross_groups(
        &self,
        groups: &[&[TextField]],
        query: &str,
        words: Words,
    ) -> Clause {
        best_of(
            groups
                .iter()
                .map(|group| self.cross_fields(group, query, words, 1.0))
                .collect(),
            0.0,
        )
    }

    pub(crate) fn phrase(&self, field: TextField, query: &str, boost: f64) -> Clause {
        match Self::search_analyzer(field) {
            Some(analyzer) => self.phrase_as(field, analyzer, query, boost),
            None => self.whole_value(field, query, boost),
        }
    }

    pub(crate) fn phrase_as(
        &self,
        field: TextField,
        analyzer: Analyzer,
        query: &str,
        boost: f64,
    ) -> Clause {
        let slots: Vec<(usize, Vec<String>)> = self
            .alternatives_by_position(analyzer, query)
            .into_iter()
            .take(PHRASE_WORDS_KEPT)
            .collect();
        let first = slots.first().map_or(0, |(position, _)| *position);
        let stacked = slots.iter().any(|(_, texts)| texts.len() > 1);
        let position_count = self.position_count_field(field.field);
        let inner: Clause = match slots.as_slice() {
            [] => return Box::new(EmptyQuery),
            [(_, texts)] => return boosted(self.term(field.field, texts, &[]), boost),
            _ if stacked || position_count.is_some() => Box::new(Alternatives {
                field: field.field,
                slots: slots
                    .into_iter()
                    .map(|(position, texts)| {
                        (
                            u32::try_from(position.saturating_sub(first)).unwrap_or(u32::MAX),
                            texts
                                .iter()
                                .map(|text| Term::from_field_text(field.field, text))
                                .collect(),
                        )
                    })
                    .collect(),
                position_count,
            }),
            _ => Box::new(PhraseQuery::new_with_offset(
                slots
                    .into_iter()
                    .filter_map(|(position, texts)| {
                        texts.first().map(|text| {
                            (
                                position.saturating_sub(first),
                                Term::from_field_text(field.field, text),
                            )
                        })
                    })
                    .collect(),
            )),
        };
        boosted(self.statistics(field.field, inner, &[]), boost)
    }

    pub(crate) fn whole_value(&self, field: TextField, query: &str, boost: f64) -> Clause {
        let Analyzed::WholeValue(normalizer) = field.analyzed else {
            return self.match_words(field, query, Words::Any, boost);
        };
        let value = self.analysis.normalize(normalizer, query);
        boosted(
            self.term(field.field, std::slice::from_ref(&value), &[]),
            boost,
        )
    }

    pub(crate) fn prefix(&self, field: TextField, query: &str) -> Clause {
        let Analyzed::WholeValue(normalizer) = field.analyzed else {
            return Box::new(EmptyQuery);
        };
        let value = self.analysis.normalize(normalizer, query);
        let mut phrase_prefix =
            PhrasePrefixQuery::new(vec![Term::from_field_text(field.field, &value)]);
        phrase_prefix.set_max_expansions(u32::MAX);
        boxed(phrase_prefix)
    }

    pub(crate) fn fuzzy_all(
        &self,
        field: TextField,
        query: &str,
        low: usize,
        high: usize,
        prefix_letters: usize,
    ) -> Clause {
        let Some(analyzer) = Self::search_analyzer(field) else {
            return Box::new(EmptyQuery);
        };
        all(self
            .distinct_tokens(analyzer, query)
            .into_iter()
            .map(|word| {
                let distance = qafiyah_search::auto_distance(&word, low, high);
                let similar = most_similar(
                    similar_terms(self.searcher, field.field, &word, distance, prefix_letters),
                    SIMILAR_TERMS_KEPT,
                );
                if similar.is_empty() {
                    boxed(EmptyQuery)
                } else {
                    Box::new(TermSetQuery::new(
                        similar.into_iter().map(|found| found.term),
                    ))
                }
            })
            .collect())
    }

    pub(crate) fn fuzzy_scored(
        &self,
        field: TextField,
        query: &str,
        low: usize,
        high: usize,
        boost: f64,
    ) -> Clause {
        let Some(analyzer) = Self::search_analyzer(field) else {
            return Box::new(EmptyQuery);
        };
        let words: Vec<Clause> = self
            .distinct_tokens(analyzer, query)
            .into_iter()
            .map(|word| {
                let distance = qafiyah_search::auto_distance(&word, low, high);
                let similar = most_similar(
                    similar_terms(self.searcher, field.field, &word, distance, 0),
                    SIMILAR_TERMS_KEPT,
                );
                any(similar
                    .into_iter()
                    .map(|found| {
                        boxed(ConstScoreQuery::new(
                            Box::new(TermQuery::new(found.term, IndexRecordOption::Basic)),
                            found.similarity,
                        ))
                    })
                    .collect())
            })
            .collect();
        Box::new(BoostQuery::new(any(words), to_tantivy_score(boost)))
    }

    pub(crate) fn fuzzy_phrase(
        &self,
        field: TextField,
        query: &str,
        fuzzy_min_letters: usize,
        folded: impl Fn(&str) -> String,
    ) -> Clause {
        let Some(analyzer) = Self::search_analyzer(field) else {
            return Box::new(EmptyQuery);
        };
        let mut positions: Vec<Vec<Term>> = Vec::new();
        for word in query.split_whitespace().take(PHRASE_WORDS_KEPT) {
            let tokens = self.tokens(analyzer, word);
            if folded(word).chars().count() >= fuzzy_min_letters {
                let Some((_, analyzed)) = tokens.first() else {
                    return Box::new(EmptyQuery);
                };
                let distance = qafiyah_search::auto_distance(word, 3, 6);
                let similar = similar_terms(self.searcher, field.field, analyzed, distance, 1);
                if similar.is_empty() {
                    return Box::new(EmptyQuery);
                }
                positions.push(
                    most_similar(similar, PHRASE_SIMILAR_TERMS_KEPT)
                        .into_iter()
                        .map(|found| found.term)
                        .collect(),
                );
            } else {
                if tokens.is_empty() {
                    return Box::new(EmptyQuery);
                }
                positions.extend(
                    tokens
                        .into_iter()
                        .map(|(_, text)| vec![Term::from_field_text(field.field, &text)]),
                );
            }
        }
        if positions.is_empty() {
            return boxed(EmptyQuery);
        }
        boxed(MultiPhrase {
            field: field.field,
            positions,
        })
    }
}

#[derive(Clone, Debug)]
pub(crate) struct MultiPhrase {
    field: Field,
    positions: Vec<Vec<Term>>,
}

impl Query for MultiPhrase {
    fn weight(&self, _scoring: EnableScoring<'_>) -> tantivy::Result<Box<dyn Weight>> {
        Ok(Box::new(self.clone()))
    }
}

type Positions = HashMap<DocId, Vec<u32>>;

fn postings_of(
    reader: &SegmentReader,
    field: Field,
    terms: &[Term],
    only: Option<&HashMap<DocId, Vec<u32>>>,
) -> tantivy::Result<HashMap<DocId, Vec<u32>>> {
    let inverted = reader.inverted_index(field)?;
    let mut found: HashMap<DocId, Vec<u32>> = HashMap::new();
    let mut buffer = Vec::new();
    let wanted: Option<Vec<DocId>> = only.map(|only| {
        let mut docs: Vec<DocId> = only.keys().copied().collect();
        docs.sort_unstable();
        docs
    });
    for term in terms {
        let Some(mut postings) =
            inverted.read_postings(term, IndexRecordOption::WithFreqsAndPositions)?
        else {
            continue;
        };
        match &wanted {
            Some(docs) => {
                for &doc in docs {
                    if postings.doc() < doc {
                        postings.seek(doc);
                    }
                    if postings.doc() == TERMINATED {
                        break;
                    }
                    if postings.doc() == doc && !reader.is_deleted(doc) {
                        postings.positions(&mut buffer);
                        found.entry(doc).or_default().extend_from_slice(&buffer);
                    }
                }
            }
            None => {
                while postings.doc() != TERMINATED {
                    let doc = postings.doc();
                    if !reader.is_deleted(doc) {
                        postings.positions(&mut buffer);
                        found.entry(doc).or_default().extend_from_slice(&buffer);
                    }
                    postings.advance();
                }
            }
        }
    }
    Ok(found)
}

impl MultiPhrase {
    fn docs(&self, reader: &SegmentReader) -> tantivy::Result<Vec<DocId>> {
        let inverted = reader.inverted_index(self.field)?;
        let mut order: Vec<(u64, usize)> = Vec::new();
        for (at, terms) in self.positions.iter().enumerate() {
            let mut frequency = 0_u64;
            for term in terms {
                frequency = frequency.saturating_add(u64::from(inverted.doc_freq(term)?));
            }
            order.push((frequency, at));
        }
        order.sort_unstable();
        let mut fetched: Vec<(&[Term], Positions)> = Vec::new();
        let mut by_position: Vec<Option<usize>> = self.positions.iter().map(|_| None).collect();
        let mut candidates: Option<HashMap<DocId, Vec<u32>>> = None;
        for (_, at) in order {
            let terms = self.positions.get(at).map_or(&[][..], Vec::as_slice);
            let index = match fetched.iter().position(|(seen, _)| *seen == terms) {
                Some(index) => index,
                None => {
                    let found = postings_of(reader, self.field, terms, candidates.as_ref())?;
                    fetched.push((terms, found));
                    fetched.len().saturating_sub(1)
                }
            };
            let Some((_, found)) = fetched.get(index) else {
                return Ok(Vec::new());
            };
            let next: HashMap<DocId, Vec<u32>> = found
                .keys()
                .filter(|doc| {
                    candidates
                        .as_ref()
                        .is_none_or(|kept| kept.contains_key(doc))
                })
                .map(|doc| (*doc, Vec::new()))
                .collect();
            if next.is_empty() {
                return Ok(Vec::new());
            }
            candidates = Some(next);
            if let Some(slot) = by_position.get_mut(at) {
                *slot = Some(index);
            }
        }
        let by_position: Vec<Option<&Positions>> = by_position
            .into_iter()
            .map(|index| {
                index
                    .and_then(|index| fetched.get(index))
                    .map(|(_, found)| found)
            })
            .collect();
        let Some(candidates) = candidates else {
            return Ok(Vec::new());
        };
        let mut docs: Vec<DocId> = candidates
            .keys()
            .copied()
            .filter(|doc| {
                let Some(Some(first)) = by_position.first() else {
                    return false;
                };
                let Some(starts) = first.get(doc) else {
                    return false;
                };
                starts.iter().any(|start| {
                    by_position.iter().enumerate().skip(1).all(|(at, map)| {
                        let wanted = u32::try_from(at).ok().and_then(|at| start.checked_add(at));
                        map.and_then(|map| map.get(doc))
                            .zip(wanted)
                            .is_some_and(|(positions, wanted)| positions.contains(&wanted))
                    })
                })
            })
            .collect();
        docs.sort_unstable();
        Ok(docs)
    }
}

struct SortedDocs {
    docs: Vec<DocId>,
    at: usize,
}

impl SortedDocs {
    fn new(docs: Vec<DocId>) -> Self {
        Self { docs, at: 0 }
    }
}

impl DocSet for SortedDocs {
    fn advance(&mut self) -> DocId {
        self.at = self.at.saturating_add(1);
        self.doc()
    }

    fn doc(&self) -> DocId {
        self.docs.get(self.at).copied().unwrap_or(TERMINATED)
    }

    fn size_hint(&self) -> u32 {
        u32::try_from(self.docs.len()).unwrap_or(u32::MAX)
    }
}

impl Weight for MultiPhrase {
    fn scorer(&self, reader: &SegmentReader, boost: Score) -> tantivy::Result<Box<dyn Scorer>> {
        Ok(Box::new(ConstScorer::new(
            SortedDocs::new(self.docs(reader)?),
            boost,
        )))
    }

    fn explain(&self, reader: &SegmentReader, doc: DocId) -> tantivy::Result<Explanation> {
        if self.docs(reader)?.contains(&doc) {
            Ok(Explanation::new("multi phrase", 1.0))
        } else {
            Err(tantivy::TantivyError::InvalidArgument(format!(
                "document {doc} does not match"
            )))
        }
    }
}

#[derive(Clone, Debug)]
struct Alternatives {
    field: Field,
    slots: Vec<(u32, Vec<Term>)>,
    position_count: Option<Field>,
}

struct AlternativesWeight {
    query: Alternatives,
    bm25: Option<Bm25Weight>,
}

impl Alternatives {
    fn is_phrase(&self) -> bool {
        self.slots.len() > 1
    }

    fn terms(&self) -> Vec<Term> {
        self.slots
            .iter()
            .flat_map(|(_, terms)| terms.iter().cloned())
            .collect()
    }

    fn bm25(&self, statistics: &dyn Bm25StatisticsProvider) -> tantivy::Result<Bm25Weight> {
        let terms = self.terms();
        if self.is_phrase() {
            return Bm25Weight::for_terms(statistics, &terms);
        }
        let mut most = 0_u64;
        for term in &terms {
            most = most.max(statistics.doc_freq(term)?);
        }
        let docs = statistics.total_num_docs()?;
        let tokens = statistics.total_num_tokens(self.field)?;
        let average = to_tantivy_score(u64_to_f64(tokens) / u64_to_f64(docs.max(1)));
        Ok(Bm25Weight::for_one_term(most, docs, average))
    }
}

struct AlternativesScorer {
    slots: Vec<(u32, Vec<tantivy::postings::SegmentPostings>)>,
    phrase: bool,
    doc: DocId,
    frequency: u32,
    bm25: Option<Bm25Weight>,
    position_counts: Option<Column<u64>>,
    norms: tantivy::fieldnorm::FieldNormReader,
}

fn slot_seek(postings: &mut [tantivy::postings::SegmentPostings], target: DocId) -> DocId {
    let mut lowest = TERMINATED;
    for posting in postings.iter_mut() {
        if posting.doc() < target {
            posting.seek(target);
        }
        lowest = lowest.min(posting.doc());
    }
    lowest
}

fn position_counts(
    postings: &mut [tantivy::postings::SegmentPostings],
    doc: DocId,
) -> HashMap<u32, u32> {
    let mut counts = HashMap::new();
    let mut positions = Vec::new();
    for posting in postings.iter_mut().filter(|posting| posting.doc() == doc) {
        positions.clear();
        posting.positions(&mut positions);
        for position in &positions {
            let count = counts.entry(*position).or_insert(0_u32);
            *count = count.saturating_add(1);
        }
    }
    counts
}

impl AlternativesScorer {
    fn frequency_at(&mut self, doc: DocId) -> u32 {
        if !self.phrase {
            return self
                .slots
                .iter()
                .flat_map(|(_, postings)| postings.iter())
                .filter(|posting| posting.doc() == doc)
                .map(Postings::term_freq)
                .fold(0, u32::saturating_add);
        }
        let counts: Vec<(u32, HashMap<u32, u32>)> = self
            .slots
            .iter_mut()
            .map(|(offset, postings)| (*offset, position_counts(postings, doc)))
            .collect();
        let Some(((_, starts), rest)) = counts.split_first() else {
            return 0;
        };
        starts
            .iter()
            .map(|(start, count)| {
                rest.iter().fold(*count, |product, (offset, at)| {
                    let wanted = start.saturating_add(*offset);
                    product.saturating_mul(at.get(&wanted).copied().unwrap_or(0))
                })
            })
            .fold(0, u32::saturating_add)
    }

    fn find(&mut self, from: DocId) -> DocId {
        let mut target = from;
        'search: loop {
            if target == TERMINATED {
                break;
            }
            for (_, postings) in &mut self.slots {
                let found = slot_seek(postings, target);
                if found != target {
                    target = found;
                    continue 'search;
                }
            }
            let frequency = self.frequency_at(target);
            if frequency > 0 {
                self.doc = target;
                self.frequency = frequency;
                return target;
            }
            target = target.saturating_add(1);
        }
        self.doc = TERMINATED;
        TERMINATED
    }
}

impl DocSet for AlternativesScorer {
    fn advance(&mut self) -> DocId {
        if self.doc == TERMINATED {
            return TERMINATED;
        }
        self.find(self.doc.saturating_add(1))
    }

    fn seek(&mut self, target: DocId) -> DocId {
        if self.doc != TERMINATED && target <= self.doc {
            return self.doc;
        }
        self.find(target)
    }

    fn doc(&self) -> DocId {
        self.doc
    }

    fn size_hint(&self) -> u32 {
        self.slots.first().map_or(0, |(_, postings)| {
            postings
                .iter()
                .map(DocSet::size_hint)
                .fold(0, u32::saturating_add)
        })
    }
}

impl Scorer for AlternativesScorer {
    fn score(&mut self) -> Score {
        let Some(bm25) = &self.bm25 else {
            return 1.0;
        };
        let id = match &self.position_counts {
            Some(column) => length_id(column.first(self.doc).unwrap_or(0)),
            None => self.norms.fieldnorm_id(self.doc),
        };
        bm25.score(id, self.frequency)
    }
}

fn u64_to_f64(value: u64) -> f64 {
    f64::from(u32::try_from(value).unwrap_or(u32::MAX))
}

impl Query for Alternatives {
    fn weight(&self, scoring: EnableScoring<'_>) -> tantivy::Result<Box<dyn Weight>> {
        let bm25 = match scoring {
            EnableScoring::Enabled {
                statistics_provider,
                ..
            } => Some(self.bm25(statistics_provider)?),
            EnableScoring::Disabled { .. } => None,
        };
        Ok(Box::new(AlternativesWeight {
            query: self.clone(),
            bm25,
        }))
    }

    fn query_terms<'a>(&'a self, visitor: &mut dyn FnMut(&'a Term, bool)) {
        for (_, terms) in &self.slots {
            for term in terms {
                visitor(term, self.slots.len() > 1);
            }
        }
    }
}

fn length_id(length: u64) -> u8 {
    let length = u32::try_from(length).unwrap_or(u32::MAX);
    tantivy::fieldnorm::FieldNormReader::constant(1, length).fieldnorm_id(0)
}

impl Weight for AlternativesWeight {
    fn scorer(&self, reader: &SegmentReader, boost: Score) -> tantivy::Result<Box<dyn Scorer>> {
        let inverted = reader.inverted_index(self.query.field)?;
        let phrase = self.query.is_phrase();
        let option = if phrase {
            IndexRecordOption::WithFreqsAndPositions
        } else {
            IndexRecordOption::WithFreqs
        };
        let mut slots = Vec::new();
        for (offset, terms) in &self.query.slots {
            let mut postings = Vec::new();
            for term in terms {
                if let Some(found) = inverted.read_postings(term, option)? {
                    postings.push(found);
                }
            }
            if postings.is_empty() {
                return Ok(Box::new(tantivy::query::EmptyScorer));
            }
            slots.push((*offset, postings));
        }
        let position_counts = match self.query.position_count {
            Some(position_count) => {
                let name = reader.schema().get_field_name(position_count).to_owned();
                Some(reader.fast_fields().u64(&name)?)
            }
            None => None,
        };
        let mut scorer = AlternativesScorer {
            slots,
            phrase,
            doc: 0,
            frequency: 0,
            bm25: self.bm25.as_ref().map(|bm25| bm25.boost_by(boost)),
            position_counts,
            norms: reader.get_fieldnorms_reader(self.query.field)?,
        };
        scorer.find(0);
        Ok(Box::new(scorer))
    }

    fn explain(&self, reader: &SegmentReader, doc: DocId) -> tantivy::Result<Explanation> {
        let mut scorer = self.scorer(reader, 1.0)?;
        if scorer.seek(doc) == doc {
            Ok(Explanation::new("alternatives", scorer.score()))
        } else {
            Err(tantivy::TantivyError::InvalidArgument(format!(
                "document {doc} does not match"
            )))
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub(crate) enum Factor {
    ClassicalEra(f64),
    Variant(f64),
    Popularity { weight: f64, pivot: f64 },
    PoetPopularity { factor: f64 },
}

#[derive(Debug)]
pub(crate) struct Scored {
    pub inner: Clause,
    pub factors: Vec<Factor>,
    pub matching: Vec<(Clause, f64)>,
}

impl Clone for Scored {
    fn clone(&self) -> Self {
        Self {
            inner: self.inner.box_clone(),
            factors: self.factors.clone(),
            matching: self
                .matching
                .iter()
                .map(|(clause, weight)| (clause.box_clone(), *weight))
                .collect(),
        }
    }
}

impl Query for Scored {
    fn weight(&self, scoring: EnableScoring<'_>) -> tantivy::Result<Box<dyn Weight>> {
        let filters = self
            .matching
            .iter()
            .map(|(clause, weight)| Ok((clause.weight(unscored(&scoring))?, *weight)))
            .collect::<tantivy::Result<Vec<_>>>()?;
        Ok(Box::new(ScoredWeight {
            inner: self.inner.weight(scoring)?,
            factors: self.factors.clone(),
            filters,
        }))
    }

    fn query_terms<'a>(&'a self, visitor: &mut dyn FnMut(&'a Term, bool)) {
        self.inner.query_terms(visitor);
    }
}

struct ScoredWeight {
    inner: Box<dyn Weight>,
    factors: Vec<Factor>,
    filters: Vec<(Box<dyn Weight>, f64)>,
}

struct Columns {
    era_rank: Option<Column<u64>>,
    is_primary: Option<Column<bool>>,
    viewer_count: Option<Column<i64>>,
    poem_count: Option<Column<i64>>,
}

impl Columns {
    fn of(reader: &SegmentReader) -> Self {
        let fast = reader.fast_fields();
        Self {
            era_rank: fast.u64(fast_fields::ERA_RANK).ok(),
            is_primary: fast.bool(fast_fields::IS_PRIMARY).ok(),
            viewer_count: fast.i64(fast_fields::VIEWER_COUNT).ok(),
            poem_count: fast.i64(fast_fields::POEM_COUNT).ok(),
        }
    }
}

fn i64_to_f64(value: i64) -> f64 {
    format!("{value}").parse::<f64>().unwrap_or(0.0)
}

impl Weight for ScoredWeight {
    fn scorer(&self, reader: &SegmentReader, boost: Score) -> tantivy::Result<Box<dyn Scorer>> {
        let filters = self
            .filters
            .iter()
            .map(|(weight, factor)| Ok((weight.scorer(reader, 1.0)?, *factor)))
            .collect::<tantivy::Result<Vec<_>>>()?;
        Ok(Box::new(ScoredScorer {
            inner: self.inner.scorer(reader, boost)?,
            factors: self.factors.clone(),
            filters,
            columns: Columns::of(reader),
        }))
    }

    fn explain(&self, reader: &SegmentReader, doc: DocId) -> tantivy::Result<Explanation> {
        let mut scorer = self.scorer(reader, 1.0)?;
        if scorer.seek(doc) != doc {
            return Err(tantivy::TantivyError::InvalidArgument(format!(
                "document {doc} does not match"
            )));
        }
        Ok(Explanation::new("function score", scorer.score()))
    }
}

struct ScoredScorer {
    inner: Box<dyn Scorer>,
    factors: Vec<Factor>,
    filters: Vec<(Box<dyn Scorer>, f64)>,
    columns: Columns,
}

fn matches(scorer: &mut Box<dyn Scorer>, doc: DocId) -> bool {
    if scorer.doc() < doc {
        scorer.seek(doc);
    }
    scorer.doc() == doc
}

impl DocSet for ScoredScorer {
    fn advance(&mut self) -> DocId {
        self.inner.advance()
    }

    fn seek(&mut self, target: DocId) -> DocId {
        self.inner.seek(target)
    }

    fn doc(&self) -> DocId {
        self.inner.doc()
    }

    fn size_hint(&self) -> u32 {
        self.inner.size_hint()
    }
}

impl Scorer for ScoredScorer {
    fn score(&mut self) -> Score {
        let doc = self.inner.doc();
        let mut score = to_relevance(self.inner.score());
        if doc == TERMINATED {
            return to_tantivy_score(score);
        }
        for factor in &self.factors {
            score *= match factor {
                Factor::ClassicalEra(weight) => {
                    let rank = self
                        .columns
                        .era_rank
                        .as_ref()
                        .and_then(|column| column.first(doc));
                    if rank.is_some_and(|rank| rank > 0) {
                        *weight
                    } else {
                        1.0
                    }
                }
                Factor::Variant(weight) => {
                    let primary = self
                        .columns
                        .is_primary
                        .as_ref()
                        .and_then(|column| column.first(doc));
                    if primary == Some(false) { *weight } else { 1.0 }
                }
                Factor::Popularity { weight, pivot } => {
                    let viewer_count = i64_to_f64(
                        self.columns
                            .viewer_count
                            .as_ref()
                            .and_then(|column| column.first(doc))
                            .unwrap_or(0),
                    );
                    1.0 + weight * viewer_count / (viewer_count + pivot)
                }
                Factor::PoetPopularity { factor } => {
                    let count = i64_to_f64(
                        self.columns
                            .poem_count
                            .as_ref()
                            .and_then(|column| column.first(doc))
                            .unwrap_or(0),
                    );
                    (2.0 + factor * count).log10()
                }
            };
        }
        for (filter, weight) in &mut self.filters {
            if matches(filter, doc) {
                score *= *weight;
            }
        }
        to_tantivy_score(score)
    }
}

#[derive(Debug)]
pub(crate) struct ByEra {
    pub inner: Clause,
    pub floor: f64,
    pub step: f64,
}

impl Clone for ByEra {
    fn clone(&self) -> Self {
        Self {
            inner: self.inner.box_clone(),
            floor: self.floor,
            step: self.step,
        }
    }
}

impl Query for ByEra {
    fn weight(&self, scoring: EnableScoring<'_>) -> tantivy::Result<Box<dyn Weight>> {
        Ok(Box::new(ByEraWeight {
            inner: self.inner.weight(unscored(&scoring))?,
            floor: self.floor,
            step: self.step,
        }))
    }
}

struct ByEraWeight {
    inner: Box<dyn Weight>,
    floor: f64,
    step: f64,
}

impl Weight for ByEraWeight {
    fn scorer(&self, reader: &SegmentReader, boost: Score) -> tantivy::Result<Box<dyn Scorer>> {
        Ok(Box::new(ByEraScorer {
            inner: self.inner.scorer(reader, 1.0)?,
            era_rank: reader.fast_fields().u64(fast_fields::ERA_RANK).ok(),
            floor: self.floor,
            step: self.step,
            boost: to_relevance(boost),
        }))
    }

    fn explain(&self, reader: &SegmentReader, doc: DocId) -> tantivy::Result<Explanation> {
        let mut scorer = self.scorer(reader, 1.0)?;
        if scorer.seek(doc) != doc {
            return Err(tantivy::TantivyError::InvalidArgument(format!(
                "document {doc} does not match"
            )));
        }
        Ok(Explanation::new("verbatim by era", scorer.score()))
    }
}

struct ByEraScorer {
    inner: Box<dyn Scorer>,
    era_rank: Option<Column<u64>>,
    floor: f64,
    step: f64,
    boost: f64,
}

impl DocSet for ByEraScorer {
    fn advance(&mut self) -> DocId {
        self.inner.advance()
    }

    fn seek(&mut self, target: DocId) -> DocId {
        self.inner.seek(target)
    }

    fn doc(&self) -> DocId {
        self.inner.doc()
    }

    fn size_hint(&self) -> u32 {
        self.inner.size_hint()
    }
}

impl Scorer for ByEraScorer {
    fn score(&mut self) -> Score {
        let doc = self.inner.doc();
        let rank = self
            .era_rank
            .as_ref()
            .and_then(|column| column.first(doc))
            .unwrap_or(0);
        let rank = i64_to_f64(i64::try_from(rank).unwrap_or(0));
        to_tantivy_score((self.floor + self.step + rank * self.step) * self.boost)
    }
}

fn unscored<'a>(scoring: &EnableScoring<'a>) -> EnableScoring<'a> {
    match scoring {
        EnableScoring::Enabled { searcher, .. } => EnableScoring::disabled_from_searcher(searcher),
        EnableScoring::Disabled {
            schema,
            searcher_opt,
        } => EnableScoring::Disabled {
            schema,
            searcher_opt: *searcher_opt,
        },
    }
}

pub(crate) fn scored(inner: Clause, factors: Vec<Factor>, matching: Vec<(Clause, f64)>) -> Clause {
    if factors.is_empty() && matching.is_empty() {
        return inner;
    }
    Box::new(Scored {
        inner,
        factors,
        matching,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn minimum_should_match_counts_the_required_words() {
        assert_eq!(required("2<75%", 1), 1);
        assert_eq!(required("2<75%", 2), 2);
        assert_eq!(required("2<75%", 3), 2);
        assert_eq!(required("2<75%", 4), 3);
        assert_eq!(required("2<75%", 7), 5);
        assert_eq!(required("2<-1", 2), 2);
        assert_eq!(required("2<-1", 3), 2);
        assert_eq!(required("2<-1", 6), 5);
        assert_eq!(required("-1", 1), 0);
        assert_eq!(required("-1", 4), 3);
        assert_eq!(required("-25%", 4), 3);
        assert_eq!(required("3", 2), 2);
    }

    #[test]
    fn the_constant_tiers_survive_the_float_conversion() {
        assert!((tier_score(32768) - 32768.0).abs() < f64::EPSILON);
        assert!((to_tantivy_score(4096.0) - 4096.0).abs() < f32::EPSILON);
    }
}

#[cfg(test)]
mod index_tests {
    use qafiyah_search::{IndexedPoem, NoDictionary, StoredPoem, poem_document, poems_schema};
    use tantivy::collector::Count;
    use tantivy::fieldnorm::FieldNormReader;
    use tantivy::{Index, IndexWriter};

    use super::*;

    #[test]
    fn a_title_that_starts_with_the_words_matches_the_prefix() {
        let (schema, fields) = poems_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        for id in 0..60_i64 {
            let poem = IndexedPoem {
                id,
                title: format!("يا رب {id}"),
                stored: StoredPoem::default(),
                ..IndexedPoem::default()
            };
            writer
                .add_document(poem_document(&fields, &poem, &analysis, &NoDictionary))
                .expect("a document");
        }
        writer.commit().expect("a commit");
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocumentCounts::new();
        let builder = QueryBuilder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            position_counts: &[],
        };
        let starts = builder.prefix(fields.title_exact, "يا رب");
        assert_eq!(
            searcher.search(starts.as_ref(), &Count).expect("a count"),
            60
        );
    }

    #[test]
    fn a_fuzzy_phrase_word_gets_its_edit_distance_from_the_word_as_typed() {
        let (schema, fields) = poems_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        let poem = IndexedPoem {
            id: 1,
            stored: StoredPoem {
                content: "فلا بد ان يستجيب القدر".into(),
                ..StoredPoem::default()
            },
            ..IndexedPoem::default()
        };
        writer
            .add_document(poem_document(&fields, &poem, &analysis, &NoDictionary))
            .expect("a document");
        writer.commit().expect("a commit");
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocumentCounts::new();
        let builder = QueryBuilder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            position_counts: &[],
        };
        let typed = builder.fuzzy_phrase(
            fields.content,
            "ان يستجيب القضاء",
            crate::features::search::index::rules::FUZZY_WORD_MIN_LETTERS,
            crate::features::search::index::rules::folded,
        );
        assert_eq!(searcher.search(typed.as_ref(), &Count).expect("a count"), 1);
    }

    fn content_index(texts: &[&str]) -> (Index, qafiyah_search::PoemFields, Analysis) {
        let (schema, fields) = poems_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        for (id, text) in (1_i64..).zip(texts) {
            let poem = IndexedPoem {
                id,
                stored: StoredPoem {
                    content: (*text).into(),
                    ..StoredPoem::default()
                },
                ..IndexedPoem::default()
            };
            writer
                .add_document(poem_document(&fields, &poem, &analysis, &NoDictionary))
                .expect("a document");
        }
        writer.commit().expect("a commit");
        (index, fields, analysis)
    }

    #[test]
    fn a_phrase_with_a_repeated_word_still_needs_every_word_in_order() {
        let (index, fields, analysis) = content_index(&["من قلب من قلب", "من من قلب", "قلب من"]);
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocumentCounts::new();
        let builder = QueryBuilder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            position_counts: &[],
        };
        let count = |query: &str| {
            let phrase = builder.fuzzy_phrase(
                fields.content,
                query,
                crate::features::search::index::rules::FUZZY_WORD_MIN_LETTERS,
                crate::features::search::index::rules::folded,
            );
            searcher.search(phrase.as_ref(), &Count).expect("a count")
        };
        assert_eq!(count("من قلب من"), 1);
        assert_eq!(count("من من"), 1);
        assert_eq!(count("قلب من"), 2);
    }

    #[test]
    fn a_repeated_word_matches_like_the_word_once() {
        let (index, fields, analysis) = content_index(&["من قلب", "قلب", "من"]);
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocumentCounts::new();
        let builder = QueryBuilder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            position_counts: &[],
        };
        let count = |query: &str, words: Words| {
            let clause = builder.match_words(fields.content, query, words, 1.0);
            searcher.search(clause.as_ref(), &Count).expect("a count")
        };
        assert_eq!(count("من من من", Words::Any), count("من", Words::Any));
        assert_eq!(count("من من قلب", Words::All), count("من قلب", Words::All));
    }

    #[test]
    fn a_phrase_past_its_word_limit_matches_on_its_first_words() {
        let first: Vec<String> = (0..PHRASE_WORDS_KEPT).map(|n| format!("كلمة{n}")).collect();
        let text = first.join(" ");
        let (index, fields, analysis) = content_index(&[text.as_str()]);
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocumentCounts::new();
        let builder = QueryBuilder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            position_counts: &[],
        };
        let longer = format!("{text} زيادة");
        let phrase = builder.phrase(fields.content, &longer, 1.0);
        assert_eq!(
            searcher.search(phrase.as_ref(), &Count).expect("a count"),
            1
        );
    }

    #[test]
    fn a_name_term_is_scored_with_the_length_in_positions() {
        use qafiyah_search::{IndexedPoet, StoredPoet, poet_document, poets_schema};
        use tantivy::collector::TopDocs;
        use tantivy::query::Bm25Weight;

        let (schema, fields) = poets_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        for name in ["قيس", "قيس بن الملوح العامري"] {
            let poet = IndexedPoet {
                name: name.into(),
                nickname: String::new(),
                name_en: String::new(),
                nickname_en: String::new(),
                stored: StoredPoet::default(),
            };
            writer
                .add_document(poet_document(&fields, &poet, &analysis, &NoDictionary))
                .expect("a document");
        }
        writer.commit().expect("a commit");
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocumentCounts::new();
        let builder = QueryBuilder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            position_counts: &fields.position_counts,
        };
        let query = builder.match_words(fields.name_autocomplete, "قيس", Words::Any, 1.0);
        let found = searcher
            .search(query.as_ref(), &TopDocs::with_limit(2).order_by_score())
            .expect("a search");
        let term = Term::from_field_text(fields.name_autocomplete.field, "قيس");
        let expected = Bm25Weight::for_terms(&searcher, &[term])
            .expect("a weight")
            .score(FieldNormReader::constant(1, 1).fieldnorm_id(0), 1);
        let best = found.first().map(|(score, _)| *score).expect("a match");
        assert!((best - expected).abs() < 1e-4, "{best} {expected}");
    }

    fn poets_index(names: &[&str]) -> (Index, qafiyah_search::PoetFields, Analysis) {
        use qafiyah_search::{IndexedPoet, StoredPoet, poet_document, poets_schema};

        let (schema, fields) = poets_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        for name in names {
            let poet = IndexedPoet {
                name: (*name).into(),
                nickname: String::new(),
                name_en: String::new(),
                nickname_en: String::new(),
                stored: StoredPoet::default(),
            };
            writer
                .add_document(poet_document(&fields, &poet, &analysis, &NoDictionary))
                .expect("a document");
        }
        writer.commit().expect("a commit");
        (index, fields, analysis)
    }

    fn best_score(searcher: &Searcher, query: &dyn Query) -> Score {
        use tantivy::collector::TopDocs;

        searcher
            .search(query, &TopDocs::with_limit(1).order_by_score())
            .expect("a search")
            .first()
            .map(|(score, _)| *score)
            .expect("a match")
    }

    #[test]
    fn stacked_words_score_as_one_synonym_term() {
        use tantivy::query::Bm25Weight;

        let (index, fields, analysis) = poets_index(&["ابن زيدون", "بن علي", "ابن الرومي", "قيس"]);
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocumentCounts::new();
        let builder = QueryBuilder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            position_counts: &fields.position_counts,
        };
        let query = builder.match_words(fields.name, "ابن", Words::Any, 1.0);
        let field = fields.name.field;
        let df = ["ابن", "بن"]
            .iter()
            .map(|text| {
                searcher
                    .doc_freq(&Term::from_field_text(field, text))
                    .expect("a count")
            })
            .max()
            .unwrap_or(0);
        let average =
            to_tantivy_score(u64_to_f64(searcher.total_num_tokens(field).expect("tokens")) / 4.0);
        let expected = Bm25Weight::for_one_term(df, 4, average)
            .score(FieldNormReader::constant(1, 2).fieldnorm_id(0), 2);
        let best = best_score(&searcher, query.as_ref());
        assert!((best - expected).abs() < 1e-4, "{best} {expected}");
    }

    #[test]
    fn a_phrase_counts_every_stacked_word_and_sums_the_idf_of_every_term() {
        use tantivy::query::Bm25Weight;

        let (index, fields, analysis) = poets_index(&["ابن زيدون", "بن علي", "ابن الرومي", "قيس"]);
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocumentCounts::new();
        let builder = QueryBuilder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            position_counts: &fields.position_counts,
        };
        let query = builder.phrase(fields.name, "ابن زيدون", 1.0);
        let field = fields.name.field;
        let terms: Vec<Term> = ["ابن", "بن", "زيدون"]
            .iter()
            .map(|text| Term::from_field_text(field, text))
            .collect();
        let expected = Bm25Weight::for_terms(&searcher, &terms)
            .expect("a weight")
            .score(FieldNormReader::constant(1, 2).fieldnorm_id(0), 2);
        let best = best_score(&searcher, query.as_ref());
        assert!((best - expected).abs() < 1e-4, "{best} {expected}");
    }
}
