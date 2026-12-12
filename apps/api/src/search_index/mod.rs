mod highlight;
mod poems;
mod poets;
mod query;

use std::cmp::Ordering;
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use async_trait::async_trait;
use qafiyah_search::{
    Analysis, Dictionary, IndexName, PoemFields, PoemSource, PoetFields, PoetSource,
    open_for_search, poems_schema, poets_schema, schema_hash,
};
use tantivy::collector::{Collector, SegmentCollector};
use tantivy::schema::document::Value;
use tantivy::schema::{Field, FieldType, Schema};
use tantivy::{
    DocAddress, DocId, IndexReader, Score, Searcher, SegmentOrdinal, SegmentReader, TantivyDocument,
};

use self::highlight::highlight;
use self::poems::Poems;
use self::poets::poet_query;
use self::query::{Builder, DocCounts, from_score};
use crate::constants::ES_MAX_RESULT_WINDOW;
use crate::domain::paging::{self, Slice};
use crate::domain::search::{
    Page, PoemHit, PoemSearchParams, PoetHit, PoetListParams, PoetListing, PoetPosition,
    PoetSearchParams, SearchIndex, poem_snippet,
};
use crate::domain::{PoetBrief, StoreError, Term};
use crate::metrics::Metrics;

const DICTIONARY_THREADS: usize = 2;
const DICTIONARY_CACHED_WORDS: usize = 200_000;
pub const TANTIVY: &str = "tantivy";

struct Side<F> {
    reader: IndexReader,
    fields: F,
    schema: Schema,
    counts: Mutex<Option<(u64, Arc<DocCounts>)>>,
}

impl<F> Side<F> {
    fn counts(&self, searcher: &Searcher) -> Arc<DocCounts> {
        let generation = searcher.generation().generation_id();
        if let Ok(guard) = self.counts.lock()
            && let Some((seen, counts)) = guard.as_ref()
            && *seen == generation
        {
            return Arc::clone(counts);
        }
        let counts = Arc::new(doc_counts(&self.schema, searcher));
        if let Ok(mut guard) = self.counts.lock() {
            *guard = Some((generation, Arc::clone(&counts)));
        }
        counts
    }
}

fn doc_counts(schema: &Schema, searcher: &Searcher) -> DocCounts {
    let mut counts = HashMap::new();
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
        counts.insert(field, count);
    }
    counts
}

struct Engine {
    poems: Side<PoemFields>,
    poets: Side<PoetFields>,
    analysis: Analysis,
    stems: Dictionary,
}

pub struct Tantivy {
    engine: Arc<Engine>,
    metrics: Metrics,
}

fn side<F>(root: &Path, name: IndexName, schema: Schema, fields: F) -> Result<Side<F>, String> {
    let index = open_for_search(root, name, &schema_hash(&schema))?;
    let reader = index.reader().map_err(|error| error.to_string())?;
    Ok(Side {
        reader,
        fields,
        schema,
        counts: Mutex::new(None),
    })
}

impl Tantivy {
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
        engine.poems.counts(&poems);
        let poets = engine.poets.reader.searcher();
        engine.poets.counts(&poets);
        Ok(Self {
            engine: Arc::new(engine),
            metrics,
        })
    }

    async fn run<T: Send + 'static>(
        &self,
        index: &'static str,
        work: impl FnOnce(&Engine) -> Result<T, String> + Send + 'static,
    ) -> Result<T, StoreError> {
        let engine = Arc::clone(&self.engine);
        let started = Instant::now();
        let result = tokio::task::spawn_blocking(move || work(&engine))
            .await
            .map_err(|error| StoreError::Search(error.to_string()))?
            .map_err(StoreError::Search);
        self.metrics
            .observe_search_in(TANTIVY, index, started.elapsed().as_secs_f64());
        result
    }
}

struct Everything;

struct SegmentMatches {
    segment: SegmentOrdinal,
    found: Vec<(Score, DocAddress)>,
}

impl Collector for Everything {
    type Fruit = Vec<(Score, DocAddress)>;
    type Child = SegmentMatches;

    fn for_segment(
        &self,
        segment: SegmentOrdinal,
        _reader: &SegmentReader,
    ) -> tantivy::Result<SegmentMatches> {
        Ok(SegmentMatches {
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

impl SegmentCollector for SegmentMatches {
    type Fruit = Vec<(Score, DocAddress)>;

    fn collect(&mut self, doc: DocId, score: Score) {
        self.found.push((score, DocAddress::new(self.segment, doc)));
    }

    fn harvest(self) -> Self::Fruit {
        self.found
    }
}

struct Numbers {
    columns: Vec<Option<tantivy::columnar::Column<i64>>>,
}

impl Numbers {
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

fn source<S: serde::de::DeserializeOwned>(
    searcher: &Searcher,
    field: Field,
    address: DocAddress,
) -> Result<S, String> {
    let document: TantivyDocument = searcher.doc(address).map_err(|error| error.to_string())?;
    let text = document
        .get_first(field)
        .and_then(|value| value.as_str())
        .ok_or("a document has no source")?;
    serde_json::from_str(text).map_err(|error| error.to_string())
}

fn window(total: usize) -> u32 {
    u32::try_from(total)
        .unwrap_or(u32::MAX)
        .min(ES_MAX_RESULT_WINDOW)
}

fn page<T: Clone>(rows: &[T], offset: u32, size: u32) -> Vec<T> {
    let start = usize::try_from(offset).unwrap_or(usize::MAX);
    let size = usize::try_from(size).unwrap_or(0);
    rows.iter().skip(start).take(size).cloned().collect()
}

fn by_score(a: Score, b: Score) -> Ordering {
    b.total_cmp(&a)
}

impl Engine {
    fn builder<'a>(&'a self, searcher: &'a Searcher, counts: &'a DocCounts) -> Builder<'a> {
        Builder {
            analysis: &self.analysis,
            stems: &self.stems,
            searcher,
            docs: counts,
        }
    }

    fn search_poems(&self, params: &PoemSearchParams) -> Result<Page<PoemHit>, String> {
        let searcher = self.poems.reader.searcher();
        let counts = self.poems.counts(&searcher);
        let builder = self.builder(&searcher, &counts);
        let plan = Poems {
            b: &builder,
            f: &self.poems.fields,
        }
        .plan(params);
        let found = searcher
            .search(plan.query.as_ref(), &Everything)
            .map_err(|error| error.to_string())?;
        let ids = Numbers::of(&searcher, "id");
        let (rows, total): (Vec<(Score, DocAddress)>, u32) = if plan.has_text {
            let primaries = Numbers::of(&searcher, "primaryId");
            let mut best: HashMap<i64, (Score, i64, DocAddress)> = HashMap::new();
            for (score, address) in found {
                let id = ids.at(address);
                let entry = best
                    .entry(primaries.at(address))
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
            let total = window(best.len());
            let mut groups: Vec<(Score, i64, DocAddress)> = best.into_values().collect();
            groups.sort_by(|a, b| by_score(a.0, b.0).then_with(|| a.1.cmp(&b.1)));
            (
                groups
                    .into_iter()
                    .map(|(score, _, address)| (score, address))
                    .collect(),
                total,
            )
        } else {
            let total = window(found.len());
            let mut rows: Vec<(Score, i64, DocAddress)> = found
                .into_iter()
                .map(|(score, address)| (score, ids.at(address), address))
                .collect();
            if plan.favor_classical {
                rows.sort_by(|a, b| by_score(a.0, b.0).then_with(|| b.1.cmp(&a.1)));
            } else {
                rows.sort_by_key(|row| std::cmp::Reverse(row.1));
            }
            (
                rows.into_iter()
                    .map(|(score, _, address)| (score, address))
                    .collect(),
                total,
            )
        };
        let hits = page(&rows, params.offset, params.page_size)
            .into_iter()
            .map(|(score, address)| {
                let poem: PoemSource = source(&searcher, self.poems.fields.source, address)?;
                let marked = plan
                    .has_text
                    .then(|| highlight(&poem.content, &plan.marks, &self.analysis, &self.stems))
                    .flatten();
                Ok(PoemHit {
                    snippet: poem_snippet(marked.as_deref(), &poem.content),
                    relevance: from_score(score),
                    title: poem.title_display,
                    slug: poem.slug,
                    poet: PoetBrief {
                        name: poem.poet_name_display,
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
        Ok(Page { hits, total })
    }

    fn poets_found(
        &self,
        q: &str,
        exact: bool,
        era_slugs: &[String],
    ) -> Result<(Searcher, Vec<PoetRow>), String> {
        let searcher = self.poets.reader.searcher();
        let counts = self.poets.counts(&searcher);
        let builder = self.builder(&searcher, &counts);
        let query = poet_query(&builder, &self.poets.fields, q, exact, era_slugs);
        let found = searcher
            .search(query.as_ref(), &Everything)
            .map_err(|error| error.to_string())?;
        let rows = found
            .into_iter()
            .map(|(score, address)| {
                let poet: PoetSource = source(&searcher, self.poets.fields.source, address)?;
                Ok(PoetRow { score, poet })
            })
            .collect::<Result<Vec<_>, String>>()?;
        Ok((searcher, rows))
    }

    fn search_poets(&self, params: &PoetSearchParams) -> Result<Page<PoetHit>, String> {
        let (_, mut rows) = self.poets_found(&params.q, params.exact, &params.era_slugs)?;
        if params.q.is_empty() {
            rows.sort_by_key(|row| std::cmp::Reverse(row.poet.id));
        } else {
            rows.sort_by(|a, b| {
                by_score(a.score, b.score)
                    .then_with(|| b.poet.poems_count.cmp(&a.poet.poems_count))
                    .then_with(|| a.poet.name_sort.cmp(&b.poet.name_sort))
                    .then_with(|| a.poet.id.cmp(&b.poet.id))
            });
        }
        let total = window(rows.len());
        let hits = page(&rows, params.offset, params.page_size)
            .into_iter()
            .map(|row| PoetHit {
                relevance: from_score(row.score),
                name: row.poet.name_display,
                slug: row.poet.slug,
                era: Term {
                    name: row.poet.era_name,
                    slug: row.poet.era_slug,
                },
            })
            .collect();
        Ok(Page { hits, total })
    }

    fn list_poets(
        &self,
        params: &PoetListParams,
    ) -> Result<(Slice<PoetListing, PoetPosition>, u32), String> {
        let (_, rows) = self.poets_found(&params.q, false, &params.era_slugs)?;
        let total = u32::try_from(rows.len()).unwrap_or(u32::MAX);
        let has_text = !params.q.is_empty();
        let before = params
            .cursor
            .as_ref()
            .is_some_and(paging::Cursor::is_before);
        let position = |row: &PoetRow| PoetPosition {
            score: has_text.then(|| from_score(row.score)),
            poems_count: row.poet.poems_count,
            name_sort: row.poet.name_sort.clone(),
            id: i32::try_from(row.poet.id).unwrap_or(i32::MAX),
        };
        let order = |a: &PoetPosition, b: &PoetPosition| {
            let larger = |x: Ordering| if before { x } else { x.reverse() };
            let smaller = |x: Ordering| if before { x.reverse() } else { x };
            let score = match (a.score, b.score) {
                (Some(x), Some(y)) => larger(x.total_cmp(&y)),
                _ => Ordering::Equal,
            };
            score
                .then_with(|| larger(a.poems_count.cmp(&b.poems_count)))
                .then_with(|| smaller(a.name_sort.cmp(&b.name_sort)))
                .then_with(|| smaller(a.id.cmp(&b.id)))
        };
        let mut positioned: Vec<(PoetPosition, PoetListing)> = rows
            .iter()
            .map(|row| {
                (
                    position(row),
                    PoetListing {
                        name: row.poet.name_display.clone(),
                        slug: row.poet.slug.clone(),
                        poems_count: row.poet.poems_count,
                    },
                )
            })
            .collect();
        positioned.sort_by(|a, b| order(&a.0, &b.0));
        if let Some(cursor) = &params.cursor {
            let after = cursor.key();
            positioned.retain(|(key, _)| order(key, after) == Ordering::Greater);
        }
        let limit = usize::try_from(params.page_size.saturating_add(1)).unwrap_or(usize::MAX);
        positioned.truncate(limit);
        let page = paging::slice(
            positioned,
            params.cursor.as_ref(),
            params.page_size,
            |(position, _)| position.clone(),
        );
        Ok((page.map(|(_, listing)| listing), total))
    }
}

#[derive(Clone)]
struct PoetRow {
    score: Score,
    poet: PoetSource,
}

fn owned_poems(params: &PoemSearchParams) -> PoemSearchParams {
    PoemSearchParams {
        q: params.q.clone(),
        offset: params.offset,
        page_size: params.page_size,
        poet_slugs: params.poet_slugs.clone(),
        era_slugs: params.era_slugs.clone(),
        meter_slugs: params.meter_slugs.clone(),
        theme_slugs: params.theme_slugs.clone(),
        rhyme_slugs: params.rhyme_slugs.clone(),
        poem_type_slugs: params.poem_type_slugs.clone(),
        collection_slugs: params.collection_slugs.clone(),
        exact: params.exact,
    }
}

fn owned_poets(params: &PoetSearchParams) -> PoetSearchParams {
    PoetSearchParams {
        q: params.q.clone(),
        offset: params.offset,
        era_slugs: params.era_slugs.clone(),
        page_size: params.page_size,
        exact: params.exact,
    }
}

fn owned_list(params: &PoetListParams) -> PoetListParams {
    PoetListParams {
        q: params.q.clone(),
        era_slugs: params.era_slugs.clone(),
        cursor: params.cursor.clone(),
        page_size: params.page_size,
    }
}

#[async_trait]
impl SearchIndex for Tantivy {
    async fn search_poems(&self, params: &PoemSearchParams) -> Result<Page<PoemHit>, StoreError> {
        let params = owned_poems(params);
        self.run("poems", move |engine| engine.search_poems(&params))
            .await
    }

    async fn search_poets(&self, params: &PoetSearchParams) -> Result<Page<PoetHit>, StoreError> {
        let params = owned_poets(params);
        self.run("poets", move |engine| engine.search_poets(&params))
            .await
    }

    async fn list_poets(
        &self,
        params: &PoetListParams,
    ) -> Result<(Slice<PoetListing, PoetPosition>, u32), StoreError> {
        let params = owned_list(params);
        self.run("poets", move |engine| engine.list_poets(&params))
            .await
    }
}
