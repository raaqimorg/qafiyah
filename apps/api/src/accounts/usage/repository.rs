use async_trait::async_trait;
use chrono::DateTime;
use diesel::dsl::now;
use diesel::prelude::*;
use diesel::upsert::excluded;
use diesel_async::RunQueryDsl;

use crate::accounts::usage::service::UsageRepository;
use crate::database::accounts_schema::{api_keys, usage_hourly};
use crate::database::{PgPool, StoreError};
use crate::rate_limit::layer::SECONDS_PER_HOUR;

pub const USAGE_FLUSH_BATCH_ROWS: usize = 1_000;

pub struct PgUsage {
    pool: PgPool,
}

impl PgUsage {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl UsageRepository for PgUsage {
    async fn add(&self, counts: &[(i64, i64, u32)]) -> Result<(), StoreError> {
        let mut conn = self.pool.get().await?;
        for chunk in counts.chunks(USAGE_FLUSH_BATCH_ROWS) {
            let rows = chunk
                .iter()
                .map(|&(key_id, hour, count)| {
                    let at = hour
                        .checked_mul(SECONDS_PER_HOUR)
                        .and_then(|seconds| DateTime::from_timestamp(seconds, 0))
                        .ok_or_else(|| {
                            StoreError::Database(format!("usage hour {hour} is out of range"))
                        })?;
                    let requests = i32::try_from(count).map_err(|_| {
                        StoreError::Database(format!("usage count {count} is out of range"))
                    })?;
                    Ok((
                        usage_hourly::api_key_id.eq(key_id),
                        usage_hourly::hour.eq(at),
                        usage_hourly::requests.eq(requests),
                    ))
                })
                .collect::<Result<Vec<_>, StoreError>>()?;
            #[expect(
                clippy::arithmetic_side_effects,
                reason = "this addition builds SQL that Postgres evaluates"
            )]
            let accumulated = usage_hourly::requests + excluded(usage_hourly::requests);
            diesel::insert_into(usage_hourly::table)
                .values(rows)
                .on_conflict((usage_hourly::api_key_id, usage_hourly::hour))
                .do_update()
                .set(usage_hourly::requests.eq(accumulated))
                .execute(&mut conn)
                .await?;

            let key_ids: Vec<i64> = chunk.iter().map(|&(key_id, _, _)| key_id).collect();
            diesel::update(api_keys::table.filter(api_keys::id.eq_any(key_ids)))
                .set(api_keys::last_used_at.eq(now))
                .execute(&mut conn)
                .await?;
        }
        Ok(())
    }
}
