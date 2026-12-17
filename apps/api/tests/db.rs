#![expect(
    clippy::expect_used,
    reason = "database tests treat a failed setup as a failed test"
)]
#![expect(clippy::panic, reason = "a non-JSON response body is a failed test")]
#![expect(clippy::print_stderr, reason = "the skip notice goes to stderr")]

mod db {
    pub(crate) mod accounts;
    pub(crate) mod contract;
    pub(crate) mod search;
    pub(crate) mod translations;
}

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use axum::Router;
use axum::body::{Body, to_bytes};
use axum::http::{HeaderMap, Request, StatusCode};
use diesel::pg::Pg;
use diesel::query_builder::{BoxedSqlQuery, SqlQuery};
use diesel::sql_types::{BigInt, Bool, Text};
use diesel::{ExpressionMethods, OptionalExtension, QueryDsl, QueryableByName};
use diesel_async::RunQueryDsl;
use qafiyah_api::database::accounts_schema::users;
use qafiyah_api::database::lower;
use qafiyah_api::features::accounts::api_keys::static_api_keys::StaticApiKeys;
use qafiyah_api::features::search::index::TantivyIndex;
use qafiyah_api::observability::metrics::Metrics;
use qafiyah_api::rate_limit::buckets::McpRequestLimits;
use qafiyah_api::state::AppState;
use qafiyah_search::{
    Analysis, Dictionary, IndexName, IndexedPoem, IndexedPoet, StoredPoem, StoredPoet, index_hash,
    index_path, poem_document, poems_schema, poet_document, poets_schema,
};
use serde_json::Value;
use tokio::sync::OnceCell;
use tower::ServiceExt;

pub const INTERNAL_STATIC_API_KEY: &str = "internal-test-key";
const CHECK_STATEMENT_TIMEOUT: &str = "SET statement_timeout = '60s'";
pub const FULL_STATIC_API_KEY: &str = "full-test-key";

#[derive(Clone)]
pub struct Harness {
    pub app: Router,
    pub corpus: qafiyah_api::database::PgPool,
    pub checks: qafiyah_api::database::PgPool,
    pub accounts: qafiyah_api::database::PgPool,
    pub state: AppState,
}

pub struct TestResponse {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub body: String,
}

impl TestResponse {
    pub fn json(&self) -> Value {
        serde_json::from_str(&self.body).unwrap_or_else(|_| panic!("not JSON: {}", self.body))
    }

    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name).and_then(|v| v.to_str().ok())
    }
}

pub async fn harness() -> Option<Harness> {
    let (Ok(pg_url), Ok(accounts_url), Ok(index_dir)) = (
        std::env::var("QAFIYAH_TEST_DATABASE_URL"),
        std::env::var("QAFIYAH_TEST_ACCOUNTS_DATABASE_URL"),
        std::env::var("QAFIYAH_TEST_SEARCH_INDEX_DIR"),
    ) else {
        eprintln!("skipping: QAFIYAH_TEST_* variables are not set");
        return None;
    };
    let corpus = qafiyah_api::database::pool(
        &pg_url,
        4,
        Duration::from_secs(10),
        qafiyah_api::database::corpus_setup(),
        Duration::ZERO,
    )
    .expect("the corpus database");
    let checks = qafiyah_api::database::pool(
        &pg_url,
        4,
        Duration::from_secs(10),
        CHECK_STATEMENT_TIMEOUT.to_string(),
        Duration::ZERO,
    )
    .expect("the corpus database for checks");
    static MIGRATED: OnceCell<()> = OnceCell::const_new();
    MIGRATED
        .get_or_init(async || {
            qafiyah_api::database::migrate(&accounts_url)
                .await
                .expect("migrations apply");
        })
        .await;
    let accounts = qafiyah_api::database::pool(
        &accounts_url,
        4,
        Duration::from_secs(10),
        qafiyah_api::database::accounts_setup(),
        Duration::ZERO,
    )
    .expect("the accounts database");
    static SEARCH: std::sync::OnceLock<std::sync::Arc<TantivyIndex>> = std::sync::OnceLock::new();
    let search = SEARCH.get_or_init(|| {
        std::sync::Arc::new(
            TantivyIndex::open(Path::new(&index_dir), &dictionary_dir(), Metrics::default())
                .expect("the search index"),
        )
    });
    let metrics = Metrics::default();
    let state = AppState::new(
        corpus.clone(),
        accounts.clone(),
        search.clone(),
        StaticApiKeys::new(
            Some(INTERNAL_STATIC_API_KEY.into()),
            Some(FULL_STATIC_API_KEY.into()),
        ),
        1_000_000,
        McpRequestLimits {
            hourly_request_limit: 1_000_000,
            per_second_request_limit: 1_000_000,
            hourly_ip_request_limit: 1_000_000,
        },
        metrics,
    );
    Some(Harness {
        app: qafiyah_api::app(state.clone()),
        corpus,
        checks,
        accounts,
        state,
    })
}

#[derive(QueryableByName)]
struct TextRow {
    #[diesel(sql_type = Text)]
    value: String,
}

#[derive(QueryableByName)]
struct PairRow {
    #[diesel(sql_type = Text)]
    first: String,
    #[diesel(sql_type = Text)]
    second: String,
}

#[derive(QueryableByName)]
struct CountRow {
    #[diesel(sql_type = BigInt)]
    value: i64,
}

#[derive(QueryableByName)]
struct FlagRow {
    #[diesel(sql_type = Bool)]
    value: bool,
}

fn bound(sql: &str, binds: &[&str]) -> BoxedSqlQuery<'static, Pg, SqlQuery> {
    let mut query = diesel::sql_query(sql).into_boxed();
    for bind in binds {
        query = query.bind::<Text, _>((*bind).to_string());
    }
    query
}

impl Harness {
    pub async fn texts(&self, sql: &str, binds: &[&str]) -> Vec<String> {
        let mut conn = self.checks.get().await.expect("a corpus connection");
        bound(sql, binds)
            .load::<TextRow>(&mut conn)
            .await
            .expect(sql)
            .into_iter()
            .map(|row| row.value)
            .collect()
    }

    pub async fn text(&self, sql: &str, binds: &[&str]) -> Option<String> {
        let mut conn = self.checks.get().await.expect("a corpus connection");
        bound(sql, binds)
            .get_result::<TextRow>(&mut conn)
            .await
            .optional()
            .expect(sql)
            .map(|row| row.value)
    }

    pub async fn pair(&self, sql: &str, binds: &[&str]) -> Option<(String, String)> {
        let mut conn = self.checks.get().await.expect("a corpus connection");
        bound(sql, binds)
            .get_result::<PairRow>(&mut conn)
            .await
            .optional()
            .expect(sql)
            .map(|row| (row.first, row.second))
    }

    pub async fn count(&self, sql: &str, binds: &[&str]) -> i64 {
        let mut conn = self.checks.get().await.expect("a corpus connection");
        bound(sql, binds)
            .get_result::<CountRow>(&mut conn)
            .await
            .expect(sql)
            .value
    }

    pub async fn flag(&self, sql: &str, binds: &[&str]) -> bool {
        let mut conn = self.checks.get().await.expect("a corpus connection");
        bound(sql, binds)
            .get_result::<FlagRow>(&mut conn)
            .await
            .expect(sql)
            .value
    }

    pub async fn call(
        &self,
        method: &str,
        path: &str,
        key: Option<&str>,
        json: Option<Value>,
    ) -> TestResponse {
        let mut builder = Request::builder().method(method).uri(path);
        if let Some(key) = key {
            builder = builder.header("x-api-key", key);
        }
        let body = match json {
            Some(value) => {
                builder = builder.header("content-type", "application/json");
                Body::from(value.to_string())
            }
            None => Body::empty(),
        };
        let response = self
            .app
            .clone()
            .oneshot(builder.body(body).expect("a request"))
            .await
            .expect("infallible");
        let status = response.status();
        let headers = response.headers().clone();
        let bytes = to_bytes(response.into_body(), 64 * 1024 * 1024)
            .await
            .expect("a body");
        TestResponse {
            status,
            headers,
            body: String::from_utf8_lossy(&bytes).into_owned(),
        }
    }

    pub async fn get(&self, path: &str) -> TestResponse {
        self.call("GET", path, Some(FULL_STATIC_API_KEY), None)
            .await
    }

    pub async fn delete_user(&self, email: &str) {
        let mut conn = self.accounts.get().await.expect("an accounts connection");
        diesel::delete(users::table.filter(lower(users::email).eq(lower(email))))
            .execute(&mut conn)
            .await
            .expect("cleanup");
    }

    pub async fn isolated<F, Fut>(&self, tag: &str, body: F)
    where
        F: FnOnce(Harness, String) -> Fut,
        Fut: Future<Output = ()> + Send + 'static,
    {
        let email = unique_email(tag);
        let outcome = tokio::spawn(body(self.clone(), email.clone())).await;
        self.delete_user(&email).await;
        if let Err(error) = outcome {
            std::panic::resume_unwind(error.into_panic());
        }
    }
}

pub fn unique_email(tag: &str) -> String {
    format!("qafiyah-test-{tag}-{}@example.test", unique_suffix())
}

static SCRATCH_SEQUENCE: AtomicU64 = AtomicU64::new(0);

fn unique_suffix() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    format!(
        "{nanos}-{}",
        SCRATCH_SEQUENCE.fetch_add(1, Ordering::Relaxed)
    )
}

#[test]
fn scratch_names_never_repeat_even_within_one_clock_tick() {
    let names: std::collections::HashSet<String> = (0..10_000).map(|_| unique_suffix()).collect();
    assert_eq!(names.len(), 10_000);
}

fn text(doc: &Value, key: &str) -> String {
    doc.get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

fn number(doc: &Value, key: &str) -> i64 {
    doc.get(key).and_then(Value::as_i64).unwrap_or_default()
}

fn scratch_poem(doc: &Value) -> IndexedPoem {
    let title = text(doc, "title");
    let poet_name = text(doc, "poetName");
    IndexedPoem {
        id: number(doc, "id"),
        poet_name: poet_name.clone(),
        theme_slug: text(doc, "themeSlug"),
        rhyme_slug: text(doc, "rhymeSlug"),
        poem_type_slug: text(doc, "poemTypeSlug"),
        collection_slug: text(doc, "collectionSlug"),
        collection_name: text(doc, "collectionName"),
        poet_poem_count: number(doc, "poetPoemCount"),
        primary_id: doc
            .get("primaryId")
            .and_then(Value::as_i64)
            .unwrap_or_else(|| number(doc, "id")),
        is_primary: doc
            .get("isPrimary")
            .and_then(Value::as_bool)
            .unwrap_or(true),
        viewer_count: doc.get("viewerCount").and_then(Value::as_i64),
        stored: StoredPoem {
            slug: text(doc, "slug"),
            title: doc
                .get("storedTitle")
                .and_then(Value::as_str)
                .map_or_else(|| title.clone(), str::to_string),
            content: text(doc, "content"),
            content_en: text(doc, "contentEn"),
            poet_name: doc
                .get("storedPoetName")
                .and_then(Value::as_str)
                .map_or(poet_name, str::to_string),
            poet_slug: text(doc, "poetSlug"),
            poet_has_avatar: false,
            poet_is_anonymous: false,
            meter_name: text(doc, "meterName"),
            meter_slug: text(doc, "meterSlug"),
            era_name: text(doc, "eraName"),
            era_slug: text(doc, "eraSlug"),
        },
        title,
        title_en: text(doc, "titleEn"),
        poet_name_en: text(doc, "poetNameEn"),
    }
}

fn scratch_poet(doc: &Value) -> IndexedPoet {
    let name = text(doc, "name");
    IndexedPoet {
        nickname: text(doc, "nickname"),
        name_en: text(doc, "nameEn"),
        nickname_en: text(doc, "nicknameEn"),
        stored: StoredPoet {
            id: number(doc, "id"),
            slug: text(doc, "slug"),
            name: doc
                .get("storedName")
                .and_then(Value::as_str)
                .map_or_else(|| name.clone(), str::to_string),
            name_sort: text(doc, "nameSort"),
            era_name: text(doc, "eraName"),
            era_slug: text(doc, "eraSlug"),
            poem_count: number(doc, "poemCount"),
        },
        name,
    }
}

pub fn dictionary_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../crates/search/hunspell/ar")
}

fn write_index(
    root: &Path,
    name: IndexName,
    schema: tantivy::schema::Schema,
    documents: Vec<tantivy::TantivyDocument>,
) {
    let path = index_path(root, name, &index_hash(&schema));
    std::fs::create_dir_all(&path).expect("the scratch index directory");
    let index = tantivy::Index::create_in_dir(&path, schema).expect("a scratch index");
    let mut writer: tantivy::IndexWriter =
        index.writer(50_000_000).expect("a scratch index writer");
    for document in documents {
        writer.add_document(document).expect("a scratch document");
    }
    writer.commit().expect("the scratch documents committed");
}

pub async fn with_scratch<F, Fut>(poems: &[Value], poets: &[Value], body: F)
where
    F: FnOnce(TantivyIndex) -> Fut,
    Fut: Future<Output = ()>,
{
    let root = tempfile::tempdir().expect("a scratch directory");
    let analysis = Analysis::load().expect("the analysis");
    let stems = Dictionary::open(&dictionary_dir(), 1, 10_000).expect("the dictionary");
    let (poems_schema, poem_fields) = poems_schema();
    let (poets_schema, poet_fields) = poets_schema();
    write_index(
        root.path(),
        IndexName::Poems,
        poems_schema,
        poems
            .iter()
            .map(|doc| poem_document(&poem_fields, &scratch_poem(doc), &analysis, &stems))
            .collect(),
    );
    write_index(
        root.path(),
        IndexName::Poets,
        poets_schema,
        poets
            .iter()
            .map(|doc| poet_document(&poet_fields, &scratch_poet(doc), &analysis, &stems))
            .collect(),
    );
    let search = TantivyIndex::open(root.path(), &dictionary_dir(), Metrics::default())
        .expect("the scratch search index");
    body(search).await;
}

pub async fn with_poems<F, Fut>(docs: &[Value], body: F)
where
    F: FnOnce(TantivyIndex) -> Fut,
    Fut: Future<Output = ()>,
{
    with_scratch(docs, &[], body).await;
}

pub async fn with_poets<F, Fut>(docs: &[Value], body: F)
where
    F: FnOnce(TantivyIndex) -> Fut,
    Fut: Future<Output = ()>,
{
    with_scratch(&[], docs, body).await;
}
