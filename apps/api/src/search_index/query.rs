use std::collections::HashMap;

use qafiyah_search::{
    Analysis, Analyzed, Analyzer, DictionaryStems, TextField, most_similar, similar_terms,
};
use tantivy::columnar::Column;
use tantivy::postings::Postings;
use tantivy::query::{Bm25StatisticsProvider, Bm25Weight};
use tantivy::query::{
    BooleanQuery, BoostQuery, ConstScoreQuery, ConstScorer, DisjunctionMaxQuery, EmptyQuery,
    EnableScoring, Explanation, Occur, PhrasePrefixQuery, PhraseQuery, Query, Scorer, TermQuery,
    TermSetQuery, Weight,
};
use tantivy::schema::{Field, IndexRecordOption};
use tantivy::{DocId, DocSet, Score, Searcher, SegmentReader, TERMINATED, Term};

pub(crate) type Clause = Box<dyn Query>;

pub(crate) fn boxed(query: impl Query) -> Clause {
    Box::new(query)
}

const SIMILAR_TERMS_KEPT: usize = 50;

pub(crate) type DocCounts = HashMap<Field, u64>;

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
    Box::new(ConstScoreQuery::new(query, to_score(tier(score))))
}

pub(crate) fn to_score(value: f64) -> Score {
    format!("{value}").parse::<f32>().unwrap_or(0.0)
}

pub(crate) fn from_score(value: Score) -> f64 {
    f64::from(value)
}

pub(crate) fn tier(value: i64) -> f64 {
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
        to_score(tie_breaker),
    ))
}

pub(crate) fn boosted(query: Clause, boost: f64) -> Clause {
    Box::new(BoostQuery::new(query, to_score(boost)))
}

pub(crate) fn one_of(field: Field, values: &[String]) -> Clause {
    Box::new(TermSetQuery::new(
        values
            .iter()
            .map(|value| Term::from_field_text(field, value)),
    ))
}

pub(crate) struct Builder<'a> {
    pub analysis: &'a Analysis,
    pub stems: &'a dyn DictionaryStems,
    pub searcher: &'a Searcher,
    pub docs: &'a DocCounts,
    pub lengths: &'a [(TextField, Field)],
}

impl Builder<'_> {
    pub(crate) fn tokens(&self, analyzer: Analyzer, q: &str) -> Vec<(usize, String)> {
        self.analysis
            .analyze(analyzer, q, self.stems)
            .into_iter()
            .map(|token| (token.position, token.text))
            .collect()
    }

    fn search_analyzer(field: TextField) -> Option<Analyzer> {
        match field.analyzed {
            Analyzed::Text(Analyzer::NameAutocomplete) => Some(Analyzer::NameNormalized),
            Analyzed::Text(analyzer) => Some(analyzer),
            Analyzed::Whole(_) => None,
        }
    }

    fn statistics(&self, field: Field, inner: Clause, blend: &[Field]) -> Clause {
        Box::new(FieldStatistics {
            inner,
            docs: self.docs.get(&field).copied(),
            blend: blend.to_vec(),
        })
    }

    fn term_query(&self, term: Term) -> Clause {
        let field = term.field();
        match self.lengths.iter().find(|(text, _)| text.field == field) {
            Some((_, length)) => Box::new(LengthTerm {
                term,
                length: *length,
            }),
            None => Box::new(TermQuery::new(term, IndexRecordOption::WithFreqs)),
        }
    }

    fn term(&self, field: Field, text: &str, blend: &[Field]) -> Clause {
        let inner = self.term_query(Term::from_field_text(field, text));
        self.statistics(field, inner, blend)
    }

    pub(crate) fn match_words(
        &self,
        field: TextField,
        q: &str,
        words: Words,
        boost: f64,
    ) -> Clause {
        let Some(analyzer) = Self::search_analyzer(field) else {
            return self.whole(field, q, boost);
        };
        let clauses: Vec<Clause> = self
            .tokens(analyzer, q)
            .into_iter()
            .map(|(_, text)| self.term(field.field, &text, &[]))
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
        q: &str,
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
            .tokens(analyzer, q)
            .into_iter()
            .map(|(_, text)| {
                best_of(
                    group
                        .iter()
                        .map(|field| self.term(*field, &text, &group))
                        .collect(),
                    0.0,
                )
            })
            .collect();
        boosted(Self::combine(clauses, words), boost)
    }

    pub(crate) fn cross_groups(&self, groups: &[&[TextField]], q: &str, words: Words) -> Clause {
        best_of(
            groups
                .iter()
                .map(|group| self.cross_fields(group, q, words, 1.0))
                .collect(),
            0.0,
        )
    }

    pub(crate) fn phrase(&self, field: TextField, q: &str, boost: f64) -> Clause {
        match Self::search_analyzer(field) {
            Some(analyzer) => self.phrase_as(field, analyzer, q, boost),
            None => self.whole(field, q, boost),
        }
    }

    pub(crate) fn phrase_as(
        &self,
        field: TextField,
        analyzer: Analyzer,
        q: &str,
        boost: f64,
    ) -> Clause {
        let mut seen: Vec<usize> = Vec::new();
        let mut terms: Vec<(usize, Term)> = Vec::new();
        for (position, text) in self.tokens(analyzer, q) {
            if seen.contains(&position) {
                continue;
            }
            seen.push(position);
            terms.push((position, Term::from_field_text(field.field, &text)));
        }
        let first = terms.first().map_or(0, |(position, _)| *position);
        let inner: Clause = match terms.as_slice() {
            [] => return Box::new(EmptyQuery),
            [(_, term)] => self.term_query(term.clone()),
            _ => Box::new(PhraseQuery::new_with_offset(
                terms
                    .into_iter()
                    .map(|(position, term)| (position.saturating_sub(first), term))
                    .collect(),
            )),
        };
        boosted(self.statistics(field.field, inner, &[]), boost)
    }

    pub(crate) fn whole(&self, field: TextField, q: &str, boost: f64) -> Clause {
        let Analyzed::Whole(normalizer) = field.analyzed else {
            return self.match_words(field, q, Words::Any, boost);
        };
        let value = self.analysis.normalize(normalizer, q);
        boosted(self.term(field.field, &value, &[]), boost)
    }

    pub(crate) fn prefix(&self, field: TextField, q: &str) -> Clause {
        let Analyzed::Whole(normalizer) = field.analyzed else {
            return Box::new(EmptyQuery);
        };
        let value = self.analysis.normalize(normalizer, q);
        let mut query = PhrasePrefixQuery::new(vec![Term::from_field_text(field.field, &value)]);
        query.set_max_expansions(u32::MAX);
        boxed(query)
    }

    pub(crate) fn fuzzy_all(
        &self,
        field: TextField,
        q: &str,
        low: usize,
        high: usize,
        prefix_letters: usize,
    ) -> Clause {
        let Some(analyzer) = Self::search_analyzer(field) else {
            return Box::new(EmptyQuery);
        };
        all(self
            .tokens(analyzer, q)
            .into_iter()
            .map(|(_, word)| {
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
        q: &str,
        low: usize,
        high: usize,
        boost: f64,
    ) -> Clause {
        let Some(analyzer) = Self::search_analyzer(field) else {
            return Box::new(EmptyQuery);
        };
        let words: Vec<Clause> = self
            .tokens(analyzer, q)
            .into_iter()
            .map(|(_, word)| {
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
        Box::new(BoostQuery::new(any(words), to_score(boost)))
    }

    pub(crate) fn fuzzy_phrase(
        &self,
        field: TextField,
        q: &str,
        fuzzy_min_letters: usize,
        folded: impl Fn(&str) -> String,
    ) -> Clause {
        let Some(analyzer) = Self::search_analyzer(field) else {
            return Box::new(EmptyQuery);
        };
        let mut positions: Vec<Vec<Term>> = Vec::new();
        for word in q.split_whitespace() {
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
                positions.push(similar.into_iter().map(|found| found.term).collect());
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

fn postings_of(
    reader: &SegmentReader,
    field: Field,
    terms: &[Term],
    only: Option<&HashMap<DocId, Vec<u32>>>,
) -> tantivy::Result<HashMap<DocId, Vec<u32>>> {
    let inverted = reader.inverted_index(field)?;
    let mut found: HashMap<DocId, Vec<u32>> = HashMap::new();
    let mut buffer = Vec::new();
    for term in terms {
        let Some(mut postings) =
            inverted.read_postings(term, IndexRecordOption::WithFreqsAndPositions)?
        else {
            continue;
        };
        while postings.doc() != TERMINATED {
            let doc = postings.doc();
            if !reader.is_deleted(doc) && only.is_none_or(|only| only.contains_key(&doc)) {
                postings.positions(&mut buffer);
                found.entry(doc).or_default().extend_from_slice(&buffer);
            }
            postings.advance();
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
        let mut by_position: Vec<Option<HashMap<DocId, Vec<u32>>>> =
            self.positions.iter().map(|_| None).collect();
        let mut candidates: Option<HashMap<DocId, Vec<u32>>> = None;
        for (_, at) in order {
            let terms = self.positions.get(at).map_or(&[][..], Vec::as_slice);
            let found = postings_of(reader, self.field, terms, candidates.as_ref())?;
            if found.is_empty() {
                return Ok(Vec::new());
            }
            candidates = Some(found.keys().map(|doc| (*doc, Vec::new())).collect());
            if let Some(slot) = by_position.get_mut(at) {
                *slot = Some(found);
            }
        }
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
                        map.as_ref()
                            .and_then(|map| map.get(doc))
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
struct LengthTerm {
    term: Term,
    length: Field,
}

struct LengthTermWeight {
    term: Term,
    length: Field,
    bm25: Option<Bm25Weight>,
}

impl Query for LengthTerm {
    fn weight(&self, scoring: EnableScoring<'_>) -> tantivy::Result<Box<dyn Weight>> {
        let bm25 = match scoring {
            EnableScoring::Enabled {
                statistics_provider,
                ..
            } => Some(Bm25Weight::for_terms(
                statistics_provider,
                std::slice::from_ref(&self.term),
            )?),
            EnableScoring::Disabled { .. } => None,
        };
        Ok(Box::new(LengthTermWeight {
            term: self.term.clone(),
            length: self.length,
            bm25,
        }))
    }

    fn query_terms<'a>(&'a self, visitor: &mut dyn FnMut(&'a Term, bool)) {
        visitor(&self.term, false);
    }
}

struct LengthTermScorer {
    postings: tantivy::postings::SegmentPostings,
    lengths: Column<u64>,
    bm25: Option<Bm25Weight>,
}

fn length_id(length: u64) -> u8 {
    let length = u32::try_from(length).unwrap_or(u32::MAX);
    tantivy::fieldnorm::FieldNormReader::constant(1, length).fieldnorm_id(0)
}

impl DocSet for LengthTermScorer {
    fn advance(&mut self) -> DocId {
        self.postings.advance()
    }

    fn seek(&mut self, target: DocId) -> DocId {
        self.postings.seek(target)
    }

    fn doc(&self) -> DocId {
        self.postings.doc()
    }

    fn size_hint(&self) -> u32 {
        self.postings.size_hint()
    }
}

impl Scorer for LengthTermScorer {
    fn score(&mut self) -> Score {
        let Some(bm25) = &self.bm25 else {
            return 1.0;
        };
        let length = self.lengths.first(self.doc()).unwrap_or(0);
        bm25.score(length_id(length), self.postings.term_freq())
    }
}

impl Weight for LengthTermWeight {
    fn scorer(&self, reader: &SegmentReader, boost: Score) -> tantivy::Result<Box<dyn Scorer>> {
        let postings = reader
            .inverted_index(self.term.field())?
            .read_postings(&self.term, IndexRecordOption::WithFreqs)?;
        let Some(postings) = postings else {
            return Ok(Box::new(tantivy::query::EmptyScorer));
        };
        let name = reader.schema().get_field_name(self.length).to_owned();
        Ok(Box::new(LengthTermScorer {
            postings,
            lengths: reader.fast_fields().u64(&name)?,
            bm25: self.bm25.as_ref().map(|bm25| bm25.boost_by(boost)),
        }))
    }

    fn explain(&self, reader: &SegmentReader, doc: DocId) -> tantivy::Result<Explanation> {
        let mut scorer = self.scorer(reader, 1.0)?;
        if scorer.seek(doc) == doc {
            Ok(Explanation::new("length term", scorer.score()))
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
    AlternateReading(f64),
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
    viewers: Option<Column<i64>>,
    poems_count: Option<Column<i64>>,
}

impl Columns {
    fn of(reader: &SegmentReader) -> Self {
        let fast = reader.fast_fields();
        Self {
            era_rank: fast.u64("eraRank").ok(),
            is_primary: fast.bool("isPrimary").ok(),
            viewers: fast.i64("viewers").ok(),
            poems_count: fast.i64("poemsCount").ok(),
        }
    }
}

fn number(value: i64) -> f64 {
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
        let mut score = from_score(self.inner.score());
        if doc == TERMINATED {
            return to_score(score);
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
                Factor::AlternateReading(weight) => {
                    let primary = self
                        .columns
                        .is_primary
                        .as_ref()
                        .and_then(|column| column.first(doc));
                    if primary == Some(false) { *weight } else { 1.0 }
                }
                Factor::Popularity { weight, pivot } => {
                    let viewers = number(
                        self.columns
                            .viewers
                            .as_ref()
                            .and_then(|column| column.first(doc))
                            .unwrap_or(0),
                    );
                    1.0 + weight * viewers / (viewers + pivot)
                }
                Factor::PoetPopularity { factor } => {
                    let count = number(
                        self.columns
                            .poems_count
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
        to_score(score)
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
            era_rank: reader.fast_fields().u64("eraRank").ok(),
            floor: self.floor,
            step: self.step,
            boost: from_score(boost),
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
        let rank = number(i64::try_from(rank).unwrap_or(0));
        to_score((self.floor + self.step + rank * self.step) * self.boost)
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
    fn minimum_should_match_follows_the_elasticsearch_arithmetic() {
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
        assert!((tier(32768) - 32768.0).abs() < f64::EPSILON);
        assert!((to_score(4096.0) - 4096.0).abs() < f32::EPSILON);
    }
}

#[cfg(test)]
mod index_tests {
    use qafiyah_search::{NoDictionary, Poem, PoemSource, poem_document, poems_schema};
    use tantivy::collector::Count;
    use tantivy::{Index, IndexWriter};

    use super::*;

    #[test]
    fn a_title_that_starts_with_the_words_matches_the_prefix() {
        let (schema, fields) = poems_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        for id in 0..60_i64 {
            let poem = Poem {
                id,
                title: format!("يا رب {id}"),
                source: PoemSource::default(),
                ..Poem::default()
            };
            writer
                .add_document(poem_document(&fields, &poem, &analysis, &NoDictionary))
                .expect("a document");
        }
        writer.commit().expect("a commit");
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocCounts::new();
        let builder = Builder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            lengths: &[],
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
        let poem = Poem {
            id: 1,
            source: PoemSource {
                content: "فلا بد ان يستجيب القدر".into(),
                ..PoemSource::default()
            },
            ..Poem::default()
        };
        writer
            .add_document(poem_document(&fields, &poem, &analysis, &NoDictionary))
            .expect("a document");
        writer.commit().expect("a commit");
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocCounts::new();
        let builder = Builder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            lengths: &[],
        };
        let typed = builder.fuzzy_phrase(
            fields.content,
            "ان يستجيب القضاء",
            crate::es::query::FUZZY_WORD_MIN_LETTERS,
            crate::es::query::folded,
        );
        assert_eq!(searcher.search(typed.as_ref(), &Count).expect("a count"), 1);
    }

    #[test]
    fn a_name_term_is_scored_with_the_length_in_positions() {
        use qafiyah_search::{Poet, PoetSource, poet_document, poets_schema};
        use tantivy::collector::TopDocs;
        use tantivy::fieldnorm::FieldNormReader;
        use tantivy::query::Bm25Weight;

        let (schema, fields) = poets_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        for name in ["قيس", "قيس بن الملوح العامري"] {
            let poet = Poet {
                name: name.into(),
                nickname: String::new(),
                source: PoetSource::default(),
            };
            writer
                .add_document(poet_document(&fields, &poet, &analysis, &NoDictionary))
                .expect("a document");
        }
        writer.commit().expect("a commit");
        let searcher = index.reader().expect("a reader").searcher();
        let docs = DocCounts::new();
        let builder = Builder {
            analysis: &analysis,
            stems: &NoDictionary,
            searcher: &searcher,
            docs: &docs,
            lengths: &fields.lengths,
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
}
