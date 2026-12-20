#[path = "../generated/diesel/accounts.gen.rs"]
pub mod accounts_schema;

use std::collections::VecDeque;
use std::time::Duration;

use deadpool::Runtime;
use deadpool::managed::PoolError;
use diesel::connection::{Instrumentation, InstrumentationEvent};
use diesel::pg::Pg;
use diesel::query_builder::{AstPass, Query, QueryFragment, QueryId};
use diesel::query_dsl::RunQueryDslSupport;
use diesel::sql_types::{Interval, Nullable, Text, Timestamptz};
use diesel::{Connection, ConnectionError, QueryResult};
use diesel_async::async_connection_wrapper::AsyncConnectionWrapper;
use diesel_async::pooled_connection::deadpool::{Object, Pool};
use diesel_async::pooled_connection::{
    AsyncDieselConnectionManager, ManagerConfig, RecyclingMethod,
};
use diesel_async::{AsyncConnection, AsyncPgConnection, SimpleAsyncConnection};
use diesel_migrations::{EmbeddedMigrations, MigrationHarness, embed_migrations};
use tracing::Instrument;

use crate::observability::tracing::{TARGET, mark_failed};
pub use qafiyah_corpus::schema as corpus;

pub const PG_STATEMENT_TIMEOUT_SECONDS: u64 = 5;
pub const PG_ACQUIRE_TIMEOUT_SECONDS: u64 = 2;
pub const PG_CONNECT_RETRY_SECONDS: u64 = 2;
pub const PG_CONNECT_RETRY_INTERVAL_MILLISECONDS: u64 = 50;
pub const PG_LOCK_TIMEOUT_SECONDS: u64 = 2;
pub const PG_POOL_MAX_CONNECTIONS: usize = 20;
pub const PG_ACCOUNTS_POOL_MAX_CONNECTIONS: usize = 5;

#[diesel::declare_sql_function]
extern "SQL" {
    fn lower(value: Text) -> Text;
    fn coalesce(value: Nullable<Text>, fallback: Nullable<Text>) -> Nullable<Text>;
    fn date_trunc(field: Text, value: Timestamptz) -> Timestamptz;
    fn date_add(value: Timestamptz, step: Interval) -> Timestamptz;
}

const MIGRATIONS: EmbeddedMigrations = embed_migrations!("migrations");

#[derive(Clone)]
pub struct PgPool {
    pool: Pool<AsyncPgConnection>,
    connect_retry: Duration,
}

impl PgPool {
    pub async fn get(
        &self,
    ) -> Result<Object<AsyncPgConnection>, PoolError<diesel_async::pooled_connection::PoolError>>
    {
        let deadline = tokio::time::Instant::now().checked_add(self.connect_retry);
        loop {
            match self.pool.get().await {
                Err(PoolError::Backend(_))
                    if deadline.is_some_and(|end| tokio::time::Instant::now() < end) =>
                {
                    tokio::time::sleep(Duration::from_millis(
                        PG_CONNECT_RETRY_INTERVAL_MILLISECONDS,
                    ))
                    .await;
                }
                Ok(mut conn) => {
                    conn.set_instrumentation(QuerySpans::default());
                    return Ok(conn);
                }
                result => return result,
            }
        }
    }
}

pub fn corpus_setup() -> String {
    format!("SET statement_timeout = '{PG_STATEMENT_TIMEOUT_SECONDS}s'")
}

pub fn accounts_setup() -> String {
    format!(
        "SET statement_timeout = '{PG_STATEMENT_TIMEOUT_SECONDS}s'; SET lock_timeout = '{PG_LOCK_TIMEOUT_SECONDS}s'"
    )
}

pub async fn migrate(url: &str) -> Result<(), String> {
    let url = url.to_string();
    tokio::task::spawn_blocking(move || {
        let mut conn = <AsyncConnectionWrapper<AsyncPgConnection> as Connection>::establish(&url)
            .map_err(|error| error.to_string())?;
        conn.run_pending_migrations(MIGRATIONS)
            .map(|_| ())
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

// TestResponse unnamed so Postgres plans it for its ids; a cached generic plan walks every poem.
pub struct Uncached<Q>(pub Q);

impl<Q: Query> Query for Uncached<Q> {
    type SqlType = Q::SqlType;
}

impl<Q> RunQueryDslSupport for Uncached<Q> {}

impl<Q> QueryId for Uncached<Q> {
    type QueryId = ();
    const HAS_STATIC_QUERY_ID: bool = false;
}

impl<Q: QueryFragment<Pg>> QueryFragment<Pg> for Uncached<Q> {
    fn walk_ast<'b>(&'b self, mut out: AstPass<'_, 'b, Pg>) -> QueryResult<()> {
        out.unsafe_to_cache_prepared();
        self.0.walk_ast(out.reborrow())
    }
}

#[derive(Default)]
struct QuerySpans {
    open: VecDeque<tracing::Span>,
}

impl Instrumentation for QuerySpans {
    fn on_connection_event(&mut self, event: InstrumentationEvent<'_>) {
        match event {
            InstrumentationEvent::StartQuery { .. } => {
                self.open.push_back(tracing::info_span!(
                    target: TARGET,
                    "query",
                    "otel.kind" = "client",
                    "db.system.name" = "postgresql",
                ));
            }
            InstrumentationEvent::FinishQuery { error, .. } => {
                if let Some(span) = self.open.pop_front()
                    && error.is_some()
                {
                    mark_failed(&span);
                }
            }
            InstrumentationEvent::StartEstablishConnection { .. }
            | InstrumentationEvent::FinishEstablishConnection { .. }
            | InstrumentationEvent::CacheQuery { .. }
            | InstrumentationEvent::BeginTransaction { .. }
            | InstrumentationEvent::CommitTransaction { .. }
            | InstrumentationEvent::RollbackTransaction { .. }
            | _ => {}
        }
    }
}

pub fn pool(
    url: &str,
    max_size: usize,
    wait: Duration,
    setup: String,
    connect_retry: Duration,
) -> Result<PgPool, String> {
    let mut config = ManagerConfig::<AsyncPgConnection>::default();
    config.custom_setup = Box::new(move |url| {
        let setup = setup.clone();
        Box::pin(async move {
            let mut conn = AsyncPgConnection::establish(url).await?;
            conn.batch_execute(&setup)
                .await
                .map_err(|error| ConnectionError::BadConnection(error.to_string()))?;
            Ok(conn)
        })
    });
    config.recycling_method = RecyclingMethod::CustomFunction(Box::new(|conn| {
        Box::pin(
            conn.batch_execute("SELECT 1")
                .instrument(tracing::info_span!(target: TARGET, "pool check")),
        )
    }));
    let manager = AsyncDieselConnectionManager::<AsyncPgConnection>::new_with_config(url, config);
    let pool = Pool::builder(manager)
        .max_size(max_size)
        .wait_timeout(Some(wait))
        .create_timeout(Some(wait))
        .runtime(Runtime::Tokio1)
        .build()
        .map_err(|error| error.to_string())?;
    Ok(PgPool {
        pool,
        connect_retry,
    })
}

pub fn require_value<T>(value: Option<T>) -> Result<T, StoreError> {
    value.ok_or_else(|| StoreError::Database("unexpected null column".to_string()))
}

pub fn to_i32<T: TryInto<i32>>(value: T) -> Result<i32, StoreError> {
    value
        .try_into()
        .map_err(|_| StoreError::Database("integer out of range".to_string()))
}

impl From<diesel::result::Error> for StoreError {
    fn from(error: diesel::result::Error) -> Self {
        if is_unavailable(&error) {
            StoreError::Unavailable(error.to_string())
        } else {
            StoreError::Database(error.to_string())
        }
    }
}

fn is_unavailable(error: &diesel::result::Error) -> bool {
    use diesel::pg::sql_state;
    use diesel::result::{DatabaseErrorKind, Error};
    let Error::DatabaseError(kind, information) = error else {
        return false;
    };
    matches!(
        kind,
        DatabaseErrorKind::ClosedConnection | DatabaseErrorKind::UnableToSendCommand
    ) || information.sqlstate() == Some(sql_state::QUERY_CANCELED)
}

impl From<PoolError<diesel_async::pooled_connection::PoolError>> for StoreError {
    fn from(error: PoolError<diesel_async::pooled_connection::PoolError>) -> Self {
        match error {
            PoolError::Timeout(_) | PoolError::Backend(_) | PoolError::Closed => {
                StoreError::Unavailable(error.to_string())
            }
            PoolError::NoRuntimeSpecified | PoolError::PostCreateHook(_) => {
                StoreError::Database(error.to_string())
            }
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("database error: {0}")]
    Database(String),
    #[error("search error: {0}")]
    Search(String),
    #[error("unavailable: {0}")]
    Unavailable(String),
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, Instant};

    use deadpool::managed::PoolError;

    use super::pool;

    #[tokio::test]
    async fn a_refused_connection_is_tried_again_until_the_retry_window_ends() {
        let pool = pool(
            crate::test_support::UNREACHABLE_DATABASE_URL,
            1,
            Duration::from_millis(250),
            String::new(),
            Duration::from_millis(400),
        )
        .unwrap();
        let started = Instant::now();
        let result = pool.get().await;
        assert!(matches!(result, Err(PoolError::Backend(_))));
        assert!(started.elapsed() >= Duration::from_millis(400));
    }

    #[tokio::test]
    async fn a_pool_without_a_retry_window_fails_at_once() {
        let pool = pool(
            crate::test_support::UNREACHABLE_DATABASE_URL,
            1,
            Duration::from_millis(250),
            String::new(),
            Duration::ZERO,
        )
        .unwrap();
        let started = Instant::now();
        let result = pool.get().await;
        assert!(matches!(result, Err(PoolError::Backend(_))));
        assert!(started.elapsed() < Duration::from_millis(400));
    }
}
