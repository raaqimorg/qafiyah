pub(crate) mod highlight;
mod poems;
mod poets;
mod query;
mod rules;

use std::cmp::Ordering;
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use async_trait::async_trait;
use qafiyah_search::{
    Analysis, Analyzer, Dictionary, ENGLISH_LOCALE, IndexName, PoemFields, PoetFields,
    PositionCount, StoredPoem, StoredPoet, TextField, decode_spans, fast_fields, index_hash,
    open_for_search, poems_schema, poets_schema,
};
use tantivy::collector::{Collector, SegmentCollector};
use tantivy::postings::Postings;
use tantivy::schema::document::Value;
use tantivy::schema::{Field, FieldType, IndexRecordOption, Schema};
use tantivy::{
    DocAddress, DocId, DocSet, IndexReader, Score, Searcher, SegmentOrdinal, SegmentReader,
    TantivyDocument,
};
use tokio::sync::Semaphore;
use tracing::Instrument;

use self::highlight::{DocTerms, Mark, highlight};
use self::poems::PoemQuery;
use self::poets::poet_query;
use self::query::{DocumentCounts, QueryBuilder, to_relevance};
use crate::database::{PG_ACQUIRE_TIMEOUT_SECONDS, StoreError};
use crate::features::poets::types::{
    PoetCursorKey, PoetListParams, PoetRef, PoetSearchResult, PoetSummary,
};
use crate::features::search::service::{SearchIndex, poem_snippet};
use crate::features::search::types::{
    MAX_SEARCH_RESULT_COUNT, PoemResultType, PoemSearchParams, PoemSearchResult, PoetResultType,
    PoetSearchParams, SearchResults,
};
use crate::features::taxonomies::types::Term;
use crate::http::pagination::{self, Page};
use crate::observability::metrics::Metrics;

const DICTIONARY_THREADS: usize = 2;

const DICTIONARY_CACHED_WORDS: usize = 200_000;

pub const TANTIVY: &str = "tantivy";

struct Side<F> {
    reader: IndexReader,
    fields: F,
    schema: Schema,
    document_counts: Mutex<Option<(u64, Arc<DocumentCounts>)>>,
}

impl<F> Side<F> {
    fn document_counts(&self, searcher: &Searcher) -> Arc<DocumentCounts> {
        let generation = searcher.generation().generation_id();
        if let Ok(guard) = self.document_counts.lock()
            && let Some((seen, document_counts)) = guard.as_ref()
            && *seen == generation
        {
            return Arc::clone(document_counts);
        }
        let document_counts = Arc::new(count_documents_by_field(&self.schema, searcher));
        if let Ok(mut guard) = self.document_counts.lock() {
            *guard = Some((generation, Arc::clone(&document_counts)));
        }
        document_counts
    }
}

fn count_documents_by_field(schema: &Schema, searcher: &Searcher) -> DocumentCounts {
    let mut document_counts = HashMap::new();
    for (field, entry) in schema.fields() {
        if !matches!(entry.field_type(), FieldType::Str(options) if options.get_indexing_options().is_some())
        {
            continue;
        }
        let mut count = 0_u64;
        for segment in searcher.segment_readers() {
            let Ok(norms) = segment.get_fieldnorms_reader(field) else {
                continue;
            };
            for doc in 0..segment.max_doc() {
                if segment.is_deleted(doc) {
                    continue;
                }
                if norms.fieldnorm_id(doc) > 0 {
                    count = count.saturating_add(1);
                }
            }
        }
        document_counts.insert(field, count);
    }
    document_counts
}

struct Engine {
    poems: Side<PoemFields>,
    poets: Side<PoetFields>,
    analysis: Analysis,
    stems: Dictionary,
}

pub struct TantivyIndex {
    engine: Arc<Engine>,
    metrics: Metrics,
    slots: Arc<Semaphore>,
}

async fn in_a_slot<T: Send + 'static>(
    slots: &Arc<Semaphore>,
    wait: Duration,
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, StoreError> {
    let slot = tokio::time::timeout(wait, Arc::clone(slots).acquire_owned())
        .await
        .map_err(|_| StoreError::Unavailable("every search slot is busy".to_string()))?
        .map_err(|error| StoreError::Search(error.to_string()))?;
    tokio::task::spawn_blocking(move || {
        let result = work();
        drop(slot);
        result
    })
    .await
    .map_err(|error| StoreError::Search(error.to_string()))?
    .map_err(StoreError::Search)
}

async fn traced<T>(
    index: &'static str,
    search: impl Future<Output = Result<T, StoreError>>,
) -> Result<T, StoreError> {
    let span = tracing::info_span!(
        target: crate::observability::tracing::TARGET,
        "search",
        "otel.kind" = "client",
        "db.system.name" = TANTIVY,
        "db.collection.name" = index,
    );
    let outcome = search.instrument(span.clone()).await;
    if outcome.is_err() {
        crate::observability::tracing::mark_failed(&span);
    }
    outcome
}

fn side<F>(root: &Path, name: IndexName, schema: Schema, fields: F) -> Result<Side<F>, String> {
    let index = open_for_search(root, name, &index_hash(&schema))?;
    let reader = index.reader().map_err(|error| error.to_string())?;
    Ok(Side {
        reader,
        fields,
        schema,
        document_counts: Mutex::new(None),
    })
}

impl TantivyIndex {
    pub fn open(index_dir: &Path, dictionary_dir: &Path, metrics: Metrics) -> Result<Self, String> {
        let (poems_schema, poem_fields) = poems_schema();
        let (poets_schema, poet_fields) = poets_schema();
        let engine = Engine {
            poems: side(index_dir, IndexName::Poems, poems_schema, poem_fields)?,
            poets: side(index_dir, IndexName::Poets, poets_schema, poet_fields)?,
            analysis: Analysis::load()?,
            stems: Dictionary::open(dictionary_dir, DICTIONARY_THREADS, DICTIONARY_CACHED_WORDS)?,
        };
        let poems = engine.poems.reader.searcher();
        engine.poems.document_counts(&poems);
        let poets = engine.poets.reader.searcher();
        engine.poets.document_counts(&poets);
        let cpus = std::thread::available_parallelism().map_or(1, usize::from);
        Ok(Self {
            engine: Arc::new(engine),
            metrics,
            slots: Arc::new(Semaphore::new(cpus)),
        })
    }

    async fn run<T: Send + 'static>(
        &self,
        index: &'static str,
        work: impl FnOnce(&Engine) -> Result<T, String> + Send + 'static,
    ) -> Result<T, StoreError> {
        let engine = Arc::clone(&self.engine);
        let started = Instant::now();
        let slots = Arc::clone(&self.slots);
        let result = traced(index, async move {
            in_a_slot(
                &slots,
                Duration::from_secs(PG_ACQUIRE_TIMEOUT_SECONDS),
                move || work(&engine),
            )
            .await
        })
        .await;
        self.metrics
            .observe_search(index, started.elapsed().as_secs_f64());
        result
    }
}

struct CollectAll;

struct CollectAllSegment {
    segment: SegmentOrdinal,
    found: Vec<(Score, DocAddress)>,
}

impl Collector for CollectAll {
    type Fruit = Vec<(Score, DocAddress)>;
    type Child = CollectAllSegment;

    fn for_segment(
        &self,
        segment: SegmentOrdinal,
        _reader: &SegmentReader,
    ) -> tantivy::Result<CollectAllSegment> {
        Ok(CollectAllSegment {
            segment,
            found: Vec::new(),
        })
    }

    fn requires_scoring(&self) -> bool {
        true
    }

    fn merge_fruits(&self, fruits: Vec<Vec<(Score, DocAddress)>>) -> tantivy::Result<Self::Fruit> {
        Ok(fruits.into_iter().flatten().collect())
    }
}

impl SegmentCollector for CollectAllSegment {
    type Fruit = Vec<(Score, DocAddress)>;

    fn collect(&mut self, doc: DocId, score: Score) {
        self.found.push((score, DocAddress::new(self.segment, doc)));
    }

    fn harvest(self) -> Self::Fruit {
        self.found
    }
}

struct FastColumn {
    columns: Vec<Option<tantivy::columnar::Column<i64>>>,
}

impl FastColumn {
    fn of(searcher: &Searcher, name: &str) -> Self {
        Self {
            columns: searcher
                .segment_readers()
                .iter()
                .map(|reader| reader.fast_fields().i64(name).ok())
                .collect(),
        }
    }

    fn at(&self, address: DocAddress) -> i64 {
        usize::try_from(address.segment_ord)
            .ok()
            .and_then(|segment| self.columns.get(segment))
            .and_then(Option::as_ref)
            .and_then(|column| column.first(address.doc_id))
            .unwrap_or(0)
    }
}

fn read_stored<S: serde::de::DeserializeOwned>(
    searcher: &Searcher,
    field: Field,
    address: DocAddress,
) -> Result<S, String> {
    let document: TantivyDocument = searcher.doc(address).map_err(|error| error.to_string())?;
    read_stored_from(&document, field)
}

fn read_stored_from<S: serde::de::DeserializeOwned>(
    document: &TantivyDocument,
    field: Field,
) -> Result<S, String> {
    let text = document
        .get_first(field)
        .and_then(|value| value.as_str())
        .ok_or("a document has no stored field")?;
    serde_json::from_str(text).map_err(|error| error.to_string())
}

struct StoredTerms<'a> {
    searcher: &'a Searcher,
    address: DocAddress,
    fields: &'a PoemFields,
    normalized: Vec<(usize, usize)>,
    stemmed: Vec<(usize, usize)>,
    hamza: Vec<(usize, usize)>,
    english: Vec<(usize, usize)>,
}

impl<'a> StoredTerms<'a> {
    fn of(
        searcher: &'a Searcher,
        address: DocAddress,
        document: &TantivyDocument,
        fields: &'a PoemFields,
    ) -> Self {
        let spans = |field: Field| {
            document
                .get_first(field)
                .and_then(|value| value.as_bytes())
                .map(decode_spans)
                .unwrap_or_default()
        };
        Self {
            searcher,
            address,
            fields,
            normalized: spans(fields.content_spans),
            stemmed: spans(fields.content_stemmed_spans),
            hamza: spans(fields.content_hamza_kept_spans),
            english: spans(fields.content_en_spans),
        }
    }
}

impl DocTerms for StoredTerms<'_> {
    fn positions(&self, field: TextField, term: &str) -> Vec<u32> {
        let reader = self.searcher.segment_reader(self.address.segment_ord);
        let Ok(inverted) = reader.inverted_index(field.field) else {
            return Vec::new();
        };
        let Ok(Some(mut postings)) = inverted.read_postings(
            &tantivy::Term::from_field_text(field.field, term),
            IndexRecordOption::WithFreqsAndPositions,
        ) else {
            return Vec::new();
        };
        let mut positions = Vec::new();
        let doc = self.address.doc_id;
        if postings.doc() < doc {
            postings.seek(doc);
        }
        if postings.doc() == doc {
            postings.positions(&mut positions);
        }
        positions
    }

    fn spans(&self, field: TextField) -> &[(usize, usize)] {
        if field.field == self.fields.content_stemmed.field && !self.stemmed.is_empty() {
            &self.stemmed
        } else if field.field == self.fields.content_hamza_kept.field && !self.hamza.is_empty() {
            &self.hamza
        } else if field.field == self.fields.content_en.field {
            &self.english
        } else {
            &self.normalized
        }
    }
}

fn capped_count(count: usize) -> u32 {
    u32::try_from(count)
        .unwrap_or(u32::MAX)
        .min(MAX_SEARCH_RESULT_COUNT)
}

fn page<T: Clone>(ranked: &[T], offset: u32, size: u32) -> Vec<T> {
    let start = usize::try_from(offset).unwrap_or(usize::MAX);
    let size = usize::try_from(size).unwrap_or(0);
    ranked.iter().skip(start).take(size).cloned().collect()
}

fn first_in_order<T>(items: &mut Vec<T>, count: usize, order: impl Fn(&T, &T) -> Ordering) {
    if count == 0 {
        items.clear();
        return;
    }
    if items.len() > count {
        items.select_nth_unstable_by(count.saturating_sub(1), &order);
        items.truncate(count);
    }
    items.sort_by(order);
}

fn page_end(offset: u32, size: u32) -> usize {
    usize::try_from(offset.saturating_add(size)).unwrap_or(usize::MAX)
}

fn by_score(a: Score, b: Score) -> Ordering {
    b.total_cmp(&a)
}

impl Engine {
    fn builder<'a>(
        &'a self,
        searcher: &'a Searcher,
        document_counts: &'a DocumentCounts,
        position_counts: &'a [PositionCount],
    ) -> QueryBuilder<'a> {
        QueryBuilder {
            analysis: &self.analysis,
            stems: &self.stems,
            searcher,
            docs: document_counts,
            position_counts,
        }
    }

    fn search_poems(
        &self,
        params: &PoemSearchParams,
    ) -> Result<SearchResults<Vec<PoemSearchResult>>, String> {
        let searcher = self.poems.reader.searcher();
        let document_counts = self.poems.document_counts(&searcher);
        let builder = self.builder(
            &searcher,
            &document_counts,
            &self.poems.fields.position_counts,
        );
        let plan = PoemQuery {
            builder: &builder,
            fields: &self.poems.fields,
        }
        .plan(params);
        let collected = searcher
            .search(plan.query.as_ref(), &CollectAll)
            .map_err(|error| error.to_string())?;
        let poem_ids = FastColumn::of(&searcher, fast_fields::ID);
        let (ranked_matches, total_count): (Vec<(Score, DocAddress)>, u32) = if plan.has_text {
            let primary_ids = FastColumn::of(&searcher, fast_fields::PRIMARY_ID);
            let mut best_by_primary: HashMap<i64, (Score, i64, DocAddress)> = HashMap::new();
            for (score, address) in collected {
                let id = poem_ids.at(address);
                let entry = best_by_primary
                    .entry(primary_ids.at(address))
                    .or_insert((score, id, address));
                let better = match score.total_cmp(&entry.0) {
                    Ordering::Greater => true,
                    Ordering::Equal => id < entry.1,
                    Ordering::Less => false,
                };
                if better {
                    *entry = (score, id, address);
                }
            }
            let total_count = capped_count(best_by_primary.len());
            let mut ranked_groups: Vec<(Score, i64, DocAddress)> =
                best_by_primary.into_values().collect();
            first_in_order(
                &mut ranked_groups,
                page_end(params.offset, params.page_size),
                |a, b| by_score(a.0, b.0).then_with(|| a.1.cmp(&b.1)),
            );
            (
                ranked_groups
                    .into_iter()
                    .map(|(score, _, address)| (score, address))
                    .collect(),
                total_count,
            )
        } else {
            let total_count = capped_count(collected.len());
            let mut matches: Vec<(Score, i64, DocAddress)> = collected
                .into_iter()
                .map(|(score, address)| (score, poem_ids.at(address), address))
                .collect();
            let end = page_end(params.offset, params.page_size);
            if plan.favor_classical {
                first_in_order(&mut matches, end, |a, b| {
                    by_score(a.0, b.0).then_with(|| b.1.cmp(&a.1))
                });
            } else {
                first_in_order(&mut matches, end, |a, b| b.1.cmp(&a.1));
            }
            (
                matches
                    .into_iter()
                    .map(|(score, _, address)| (score, address))
                    .collect(),
                total_count,
            )
        };
        let searches_english = params.locale.as_deref() == Some(ENGLISH_LOCALE);
        let english_marks = [Mark::any(
            self.poems.fields.content_en,
            builder.tokens(Analyzer::EnglishStemmed, &params.query),
        )];
        let results = page(&ranked_matches, params.offset, params.page_size)
            .into_iter()
            .map(|(score, address)| {
                let document: TantivyDocument =
                    searcher.doc(address).map_err(|error| error.to_string())?;
                let poem: StoredPoem = read_stored_from(&document, self.poems.fields.stored)?;
                let stored = (plan.has_text || searches_english)
                    .then(|| StoredTerms::of(&searcher, address, &document, &self.poems.fields));
                let marked = stored
                    .as_ref()
                    .filter(|_| plan.has_text)
                    .and_then(|stored| highlight(&poem.content, &plan.marks, stored));
                let snippet = if searches_english && !poem.content_en.is_empty() {
                    let english = stored
                        .as_ref()
                        .and_then(|stored| highlight(&poem.content_en, &english_marks, stored));
                    if english.is_some() || marked.is_none() {
                        poem_snippet(english.as_deref(), &poem.content_en)
                    } else {
                        poem_snippet(marked.as_deref(), &poem.content)
                    }
                } else {
                    poem_snippet(marked.as_deref(), &poem.content)
                };
                Ok(PoemSearchResult {
                    result_type: PoemResultType::Poem,
                    snippet,
                    relevance: to_relevance(score),
                    title: poem.title,
                    slug: poem.slug,
                    poet: PoetRef {
                        name: poem.poet_name,
                        slug: poem.poet_slug,
                        has_avatar: poem.poet_has_avatar,
                        is_anonymous: poem.poet_is_anonymous,
                    },
                    meter: Term {
                        name: poem.meter_name,
                        slug: poem.meter_slug,
                    },
                    era: Term {
                        name: poem.era_name,
                        slug: poem.era_slug,
                    },
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        Ok(SearchResults {
            results,
            total_count,
        })
    }

    fn query_poet_rows(
        &self,
        query: &str,
        is_exact: bool,
        eras: &[String],
        locale: Option<&str>,
    ) -> Result<(Searcher, Vec<(Score, DocAddress)>), String> {
        let searcher = self.poets.reader.searcher();
        let document_counts = self.poets.document_counts(&searcher);
        let builder = self.builder(
            &searcher,
            &document_counts,
            &self.poets.fields.position_counts,
        );
        let searches_english = locale == Some(ENGLISH_LOCALE);
        let clause = poet_query(
            &builder,
            &self.poets.fields,
            query,
            is_exact,
            eras,
            searches_english,
        );
        let found = searcher
            .search(clause.as_ref(), &CollectAll)
            .map_err(|error| error.to_string())?;
        Ok((searcher, found))
    }

    fn search_poets(
        &self,
        params: &PoetSearchParams,
    ) -> Result<SearchResults<Vec<PoetSearchResult>>, String> {
        let (searcher, found) = self.query_poet_rows(
            &params.query,
            params.is_exact,
            &params.eras,
            params.locale.as_deref(),
        )?;
        let sort_keys = PoetSortKeys::of(&searcher, &found)?;
        let mut rows = sort_keys.rows(found);
        let total_count = capped_count(rows.len());
        let end = page_end(params.offset, params.page_size);
        if params.query.is_empty() {
            first_in_order(&mut rows, end, |a, b| b.id.cmp(&a.id));
        } else {
            first_in_order(&mut rows, end, |a, b| {
                by_score(a.score, b.score)
                    .then_with(|| b.poem_count.cmp(&a.poem_count))
                    .then_with(|| a.name_sort.cmp(b.name_sort))
                    .then_with(|| a.id.cmp(&b.id))
            });
        }
        let results = page(&rows, params.offset, params.page_size)
            .into_iter()
            .map(|row| {
                let poet: StoredPoet =
                    read_stored(&searcher, self.poets.fields.stored, row.address)?;
                Ok(PoetSearchResult {
                    result_type: PoetResultType::Poet,
                    relevance: to_relevance(row.score),
                    name: poet.name,
                    slug: poet.slug,
                    era: Term {
                        name: poet.era_name,
                        slug: poet.era_slug,
                    },
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        Ok(SearchResults {
            results,
            total_count,
        })
    }

    fn list_poets(
        &self,
        params: &PoetListParams,
    ) -> Result<SearchResults<Page<PoetSummary, PoetCursorKey>>, String> {
        let (searcher, found) =
            self.query_poet_rows(&params.query, false, &params.eras, params.locale.as_deref())?;
        let sort_keys = PoetSortKeys::of(&searcher, &found)?;
        let mut rows = sort_keys.rows(found);
        rows.retain(|row| row.poem_count > 0);
        let total_count = u32::try_from(rows.len()).unwrap_or(u32::MAX);
        let has_text = !params.query.is_empty();
        let before = params
            .cursor
            .as_ref()
            .is_some_and(pagination::Cursor::is_before);
        let order = |a: &PoetPosition<'_>, b: &PoetPosition<'_>| {
            let larger = |x: Ordering| if before { x } else { x.reverse() };
            let smaller = |x: Ordering| if before { x.reverse() } else { x };
            let score = match (a.score, b.score) {
                (Some(x), Some(y)) => larger(x.total_cmp(&y)),
                _ => Ordering::Equal,
            };
            score
                .then_with(|| larger(a.poem_count.cmp(&b.poem_count)))
                .then_with(|| smaller(a.name_sort.cmp(b.name_sort)))
                .then_with(|| smaller(a.id.cmp(&b.id)))
        };
        let mut positioned: Vec<(PoetPosition<'_>, DocAddress)> = rows
            .iter()
            .map(|row| (row.position(has_text), row.address))
            .collect();
        if let Some(cursor) = &params.cursor {
            let after = PoetPosition::of_key(cursor.key());
            positioned.retain(|(position, _)| order(position, &after) == Ordering::Greater);
        }
        let limit = usize::try_from(params.page_size.saturating_add(1)).unwrap_or(usize::MAX);
        first_in_order(&mut positioned, limit, |a, b| order(&a.0, &b.0));
        let summaries = positioned
            .into_iter()
            .map(|(position, address)| {
                let poet: StoredPoet = read_stored(&searcher, self.poets.fields.stored, address)?;
                Ok((
                    position.to_key(),
                    PoetSummary {
                        name: poet.name,
                        slug: poet.slug,
                        poem_count: position.poem_count,
                    },
                ))
            })
            .collect::<Result<Vec<_>, String>>()?;
        let page = pagination::build_page(
            summaries,
            params.cursor.as_ref(),
            params.page_size,
            |(position, _)| position.clone(),
        );
        Ok(SearchResults {
            results: page.map(|(_, summary)| summary),
            total_count,
        })
    }
}

struct PoetSortKeys {
    ids: FastColumn,
    poem_counts: FastColumn,
    name_sorts: Vec<SegmentNameSorts>,
}

#[derive(Default)]
struct SegmentNameSorts {
    ordinals: Option<tantivy::columnar::Column<u64>>,
    found_ordinals: Vec<u64>,
    names: Vec<String>,
}

impl PoetSortKeys {
    fn of(searcher: &Searcher, found: &[(Score, DocAddress)]) -> Result<Self, String> {
        let mut name_sorts = Vec::new();
        for (segment, reader) in searcher.segment_readers().iter().enumerate() {
            let Some(column) = reader
                .fast_fields()
                .str(fast_fields::NAME_SORT)
                .map_err(|error| error.to_string())?
            else {
                name_sorts.push(SegmentNameSorts::default());
                continue;
            };
            let (dictionary, ordinals) = column.into_parts();
            let mut found_ordinals: Vec<u64> = found
                .iter()
                .filter(|(_, address)| usize::try_from(address.segment_ord) == Ok(segment))
                .filter_map(|(_, address)| ordinals.first(address.doc_id))
                .collect();
            found_ordinals.sort_unstable();
            found_ordinals.dedup();
            let mut names = Vec::with_capacity(found_ordinals.len());
            dictionary
                .sorted_ords_to_term_cb(&found_ordinals, |term| {
                    names.push(String::from_utf8_lossy(term).into_owned());
                })
                .map_err(|error| error.to_string())?;
            name_sorts.push(SegmentNameSorts {
                ordinals: Some(ordinals),
                found_ordinals,
                names,
            });
        }
        Ok(Self {
            ids: FastColumn::of(searcher, fast_fields::ID),
            poem_counts: FastColumn::of(searcher, fast_fields::POEM_COUNT),
            name_sorts,
        })
    }

    fn name_sort(&self, address: DocAddress) -> &str {
        usize::try_from(address.segment_ord)
            .ok()
            .and_then(|segment| self.name_sorts.get(segment))
            .and_then(|segment| {
                let ordinal = segment.ordinals.as_ref()?.first(address.doc_id)?;
                let at = segment.found_ordinals.binary_search(&ordinal).ok()?;
                segment.names.get(at)
            })
            .map_or("", String::as_str)
    }

    fn rows(&self, found: Vec<(Score, DocAddress)>) -> Vec<PoetIndexRow<'_>> {
        found
            .into_iter()
            .map(|(score, address)| PoetIndexRow {
                score,
                address,
                id: self.ids.at(address),
                poem_count: self.poem_counts.at(address),
                name_sort: self.name_sort(address),
            })
            .collect()
    }
}

#[derive(Clone)]
struct PoetIndexRow<'a> {
    score: Score,
    address: DocAddress,
    id: i64,
    poem_count: i64,
    name_sort: &'a str,
}

impl<'a> PoetIndexRow<'a> {
    fn position(&self, has_text: bool) -> PoetPosition<'a> {
        PoetPosition {
            score: has_text.then(|| to_relevance(self.score)),
            poem_count: self.poem_count,
            name_sort: self.name_sort,
            id: i32::try_from(self.id).unwrap_or(i32::MAX),
        }
    }
}

struct PoetPosition<'a> {
    score: Option<f64>,
    poem_count: i64,
    name_sort: &'a str,
    id: i32,
}

impl<'a> PoetPosition<'a> {
    fn of_key(key: &'a PoetCursorKey) -> Self {
        Self {
            score: key.score,
            poem_count: key.poem_count,
            name_sort: &key.name_sort,
            id: key.id,
        }
    }

    fn to_key(&self) -> PoetCursorKey {
        PoetCursorKey {
            score: self.score,
            poem_count: self.poem_count,
            name_sort: self.name_sort.to_owned(),
            id: self.id,
        }
    }
}

#[async_trait]
impl SearchIndex for TantivyIndex {
    async fn search_poems(
        &self,
        params: &PoemSearchParams,
    ) -> Result<SearchResults<Vec<PoemSearchResult>>, StoreError> {
        let params = params.clone();
        self.run("poems", move |engine| engine.search_poems(&params))
            .await
    }

    async fn search_poets(
        &self,
        params: &PoetSearchParams,
    ) -> Result<SearchResults<Vec<PoetSearchResult>>, StoreError> {
        let params = params.clone();
        self.run("poets", move |engine| engine.search_poets(&params))
            .await
    }

    async fn list_poets(
        &self,
        params: &PoetListParams,
    ) -> Result<SearchResults<Page<PoetSummary, PoetCursorKey>>, StoreError> {
        let params = params.clone();
        self.run("poets", move |engine| engine.list_poets(&params))
            .await
    }
}

#[cfg(test)]
mod tests {
    use qafiyah_search::{IndexedPoem, NoDictionary, poem_document};
    use tantivy::{Index, IndexWriter};

    use super::highlight::Mark;
    use super::*;

    #[test]
    fn a_stored_poem_is_highlighted_from_its_postings_and_spans() {
        let (schema, fields) = poems_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        let content = "قِفا نَبكِ مِن ذِكرى\nحَبيبٍ وَمَنزِلِ نَبكِ";
        let poem = IndexedPoem {
            id: 1,
            stored: StoredPoem {
                content: content.into(),
                ..StoredPoem::default()
            },
            ..IndexedPoem::default()
        };
        writer
            .add_document(poem_document(&fields, &poem, &analysis, &NoDictionary))
            .expect("a document");
        writer.commit().expect("a commit");
        let searcher = index.reader().expect("a reader").searcher();
        let address = DocAddress::new(0, 0);
        let document: TantivyDocument = searcher.doc(address).expect("a document");
        let stored = StoredTerms::of(&searcher, address, &document, &fields);
        let marks = [
            Mark::phrase(
                fields.content,
                analysis
                    .analyze(Analyzer::Normalized, "ذكرى حبيب", &NoDictionary)
                    .into_iter()
                    .map(|token| (token.position, token.text))
                    .collect(),
            ),
            Mark::any(fields.content, vec![(0, "نبك".to_string())]),
        ];
        assert_eq!(
            highlight(content, &marks, &stored),
            Some(
                "قِفا <mark>نَبكِ</mark> مِن <mark>ذِكرى\nحَبيبٍ</mark> وَمَنزِلِ <mark>نَبكِ</mark>"
                    .to_string()
            )
        );
    }

    #[test]
    fn a_word_that_first_appears_in_a_later_poem_has_no_positions_in_an_earlier_one() {
        let (schema, fields) = poems_schema();
        let index = Index::create_in_ram(schema);
        let analysis = Analysis::load().expect("analysis");
        let mut writer: IndexWriter = index.writer(15_000_000).expect("a writer");
        for (id, content) in [(1, "قفا نبك"), (2, "من ذكرى حبيب")] {
            let poem = IndexedPoem {
                id,
                stored: StoredPoem {
                    content: content.into(),
                    ..StoredPoem::default()
                },
                ..IndexedPoem::default()
            };
            writer
                .add_document(poem_document(&fields, &poem, &analysis, &NoDictionary))
                .expect("a document");
        }
        writer.commit().expect("a commit");
        let searcher = index.reader().expect("a reader").searcher();
        let address = DocAddress::new(0, 0);
        let document: TantivyDocument = searcher.doc(address).expect("a document");
        let stored = StoredTerms::of(&searcher, address, &document, &fields);
        let later = analysis
            .analyze(Analyzer::Normalized, "ذكرى", &NoDictionary)
            .into_iter()
            .map(|token| token.text)
            .next()
            .expect("a token");
        let later_poem = StoredTerms::of(
            &searcher,
            DocAddress::new(0, 1),
            &searcher.doc(DocAddress::new(0, 1)).expect("a document"),
            &fields,
        );
        assert_eq!(later_poem.positions(fields.content, &later), vec![1]);
        assert_eq!(stored.positions(fields.content, &later), Vec::<u32>::new());
    }
}

#[cfg(test)]
mod span_tests {
    use opentelemetry::trace::TraceContextExt;
    use tracing_opentelemetry::OpenTelemetrySpanExt;

    use super::*;
    use crate::test_support::{exported_spans, logged, request};

    #[tokio::test]
    async fn a_search_exports_a_client_span_named_for_tantivy() {
        logged(axum::Router::new(), request("GET", "/")).await;
        let parent = tracing::info_span!(target: crate::observability::tracing::TARGET, "parent");
        let parent_context = parent.context().span().span_context().clone();
        let trace_id = parent_context.trace_id().to_string();
        traced("poems", async { Ok::<_, StoreError>(()) })
            .instrument(parent.clone())
            .await
            .expect("a search");
        drop(parent);
        let spans = exported_spans(&trace_id);
        let search = spans
            .iter()
            .find(|span| span.name == "search")
            .expect("the search span");
        let attribute = |key: &str| {
            search
                .attributes
                .iter()
                .find(|value| value.key.as_str() == key)
                .map(|value| value.value.as_str().into_owned())
        };
        assert_eq!(attribute("db.system.name").as_deref(), Some(TANTIVY));
        assert_eq!(attribute("db.collection.name").as_deref(), Some("poems"));
        assert_eq!(search.parent_span_id, parent_context.span_id());
    }
}

#[cfg(test)]
mod slot_tests {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Duration;

    use super::*;

    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn no_more_searches_run_at_once_than_there_are_slots() {
        let slots = Arc::new(Semaphore::new(2));
        let running = Arc::new(AtomicUsize::new(0));
        let most = Arc::new(AtomicUsize::new(0));
        let jobs = (0..8).map(|_| {
            let (slots, running, most) =
                (Arc::clone(&slots), Arc::clone(&running), Arc::clone(&most));
            tokio::spawn(async move {
                in_a_slot(&slots, Duration::from_secs(5), move || {
                    let now = running.fetch_add(1, Ordering::SeqCst).saturating_add(1);
                    most.fetch_max(now, Ordering::SeqCst);
                    std::thread::sleep(Duration::from_millis(20));
                    running.fetch_sub(1, Ordering::SeqCst);
                    Ok(())
                })
                .await
            })
        });
        for job in jobs.collect::<Vec<_>>() {
            job.await.expect("a job").expect("a search");
        }
        assert_eq!(most.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn the_first_items_in_order_match_a_full_sort() {
        let all: Vec<(u32, u32)> = (0..500u32)
            .map(|i| (i.wrapping_mul(7919) % 61, i))
            .collect();
        let order = |a: &(u32, u32), b: &(u32, u32)| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1));
        let mut sorted = all.clone();
        sorted.sort_by(order);
        for count in [0, 1, 20, 499, 500, 900] {
            let mut first = all.clone();
            first_in_order(&mut first, count, order);
            assert_eq!(
                first,
                sorted.iter().take(count).copied().collect::<Vec<_>>(),
                "{count}"
            );
        }
    }

    #[tokio::test]
    async fn a_search_that_finds_every_slot_busy_is_unavailable() {
        let slots = Arc::new(Semaphore::new(1));
        let _held = Arc::clone(&slots).acquire_owned().await.expect("a slot");
        let outcome = in_a_slot(&slots, Duration::from_millis(10), || Ok(())).await;
        assert!(matches!(outcome, Err(StoreError::Unavailable(_))));
    }
}
