use async_trait::async_trait;
use chrono::DateTime;
use diesel::dsl::now;
use diesel::prelude::*;
use diesel::upsert::excluded;
use diesel_async::RunQueryDsl;

use crate::database::accounts_schema::{api_keys, usage_hourly};
use crate::database::{PgPool, StoreError};
use crate::rate_limit::buckets::SECONDS_PER_HOUR;

pub const USAGE_FLUSH_BATCH_ROW_COUNT: usize = 1_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct UsageCount {
    pub api_key_id: i64,
    pub hour_index: i64,
    pub request_count: u32,
}

#[async_trait]
pub trait UsageRepository: Send + Sync {
    async fn upsert(&self, counts: &[UsageCount]) -> Result<(), StoreError>;
}

pub struct PgUsageRepository {
    pool: PgPool,
}

impl PgUsageRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl UsageRepository for PgUsageRepository {
    async fn upsert(&self, counts: &[UsageCount]) -> Result<(), StoreError> {
        let mut conn = self.pool.get().await?;
        for chunk in counts.chunks(USAGE_FLUSH_BATCH_ROW_COUNT) {
            let rows = chunk
                .iter()
                .map(|count| {
                    let hour_index = count.hour_index;
                    let hour_start = hour_index
                        .checked_mul(SECONDS_PER_HOUR)
                        .and_then(|seconds| DateTime::from_timestamp(seconds, 0))
                        .ok_or_else(|| {
                            StoreError::Database(format!("usage hour {hour_index} is out of range"))
                        })?;
                    let request_count = i32::try_from(count.request_count).map_err(|_| {
                        StoreError::Database(format!(
                            "usage count {} is out of range",
                            count.request_count
                        ))
                    })?;
                    Ok((
                        usage_hourly::api_key_id.eq(count.api_key_id),
                        usage_hourly::hour_start_at.eq(hour_start),
                        usage_hourly::request_count.eq(request_count),
                    ))
                })
                .collect::<Result<Vec<_>, StoreError>>()?;
            #[expect(
                clippy::arithmetic_side_effects,
                reason = "this addition builds SQL that Postgres evaluates"
            )]
            let accumulated = usage_hourly::request_count + excluded(usage_hourly::request_count);
            diesel::insert_into(usage_hourly::table)
                .values(rows)
                .on_conflict((usage_hourly::api_key_id, usage_hourly::hour_start_at))
                .do_update()
                .set(usage_hourly::request_count.eq(accumulated))
                .execute(&mut conn)
                .await?;

            let api_key_ids: Vec<i64> = chunk.iter().map(|count| count.api_key_id).collect();
            diesel::update(api_keys::table.filter(api_keys::id.eq_any(api_key_ids)))
                .set(api_keys::last_used_at.eq(now))
                .execute(&mut conn)
                .await?;
        }
        Ok(())
    }
}
