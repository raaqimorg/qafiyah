use async_trait::async_trait;
use chrono::{DateTime, Utc};
use diesel::dsl::{now, sum};
use diesel::prelude::*;
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};

use crate::database::accounts_schema::{api_keys, plans, usage_hourly, users};
use crate::database::{PgPool, StoreError, date_trunc};
use crate::features::accounts::api_keys::types::{
    ApiKeyClient, ApiKeyError, ApiKeySummary, NewApiKey, Plan,
};

#[async_trait]
pub trait ApiKeyRepository: Send + Sync {
    async fn find_by_hash(&self, key_hash: &[u8; 32]) -> Result<Option<ApiKeyClient>, StoreError>;
    async fn list_active_by_user_id(&self, user_id: i64) -> Result<Vec<ApiKeySummary>, StoreError>;
    async fn find_plan_by_user_id(&self, user_id: i64) -> Result<Option<Plan>, StoreError>;
    async fn create(
        &self,
        user_id: i64,
        api_key: &NewApiKey,
        label: Option<&str>,
        max_active_count: i64,
    ) -> Result<(), ApiKeyError>;
    async fn update_revoked_at(&self, user_id: i64, api_key_id: i64) -> Result<bool, StoreError>;
}

pub struct PgApiKeyRepository {
    pool: PgPool,
}

impl PgApiKeyRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

impl From<diesel::result::Error> for ApiKeyError {
    fn from(error: diesel::result::Error) -> Self {
        ApiKeyError::Store(error.into())
    }
}

#[derive(Queryable)]
struct ApiKeyRow {
    id: i64,
    prefix: String,
    label: Option<String>,
    created_at: DateTime<Utc>,
    last_used_at: Option<DateTime<Utc>>,
    hourly_request_count: Option<i32>,
}

async fn find_plan_row(
    mut conn: &AsyncPgConnection,
    user_id: i64,
) -> QueryResult<Option<(String, i32, i32)>> {
    users::table
        .inner_join(plans::table)
        .filter(users::id.eq(user_id))
        .select((
            plans::slug,
            plans::hourly_request_limit,
            plans::per_second_request_limit,
        ))
        .first(&mut conn)
        .await
        .optional()
}

async fn find_hourly_request_count(
    mut conn: &AsyncPgConnection,
    user_id: i64,
) -> QueryResult<Option<i64>> {
    usage_hourly::table
        .inner_join(api_keys::table)
        .filter(api_keys::user_id.eq(user_id))
        .filter(usage_hourly::hour_start_at.eq(date_trunc("hour", now)))
        .select(sum(usage_hourly::request_count))
        .first(&mut conn)
        .await
}

async fn create_with(
    conn: &mut AsyncPgConnection,
    user_id: i64,
    api_key: &NewApiKey,
    label: Option<&str>,
    max_active_count: i64,
) -> Result<(), ApiKeyError> {
    let user = users::table
        .find(user_id)
        .select(users::id)
        .for_update()
        .first::<i64>(&mut *conn)
        .await
        .optional()?;
    if user.is_none() {
        return Err(ApiKeyError::UserNotFound);
    }
    let active: i64 = api_keys::table
        .filter(api_keys::user_id.eq(user_id))
        .filter(api_keys::revoked_at.is_null())
        .count()
        .get_result(&mut *conn)
        .await?;
    if active >= max_active_count {
        return Err(ApiKeyError::TooManyApiKeys);
    }
    diesel::insert_into(api_keys::table)
        .values((
            api_keys::user_id.eq(user_id),
            api_keys::key_hash.eq(api_key.hash.as_slice()),
            api_keys::prefix.eq(&api_key.prefix),
            api_keys::label.eq(label),
        ))
        .execute(&mut *conn)
        .await?;
    Ok(())
}

#[async_trait]
impl ApiKeyRepository for PgApiKeyRepository {
    async fn find_by_hash(&self, key_hash: &[u8; 32]) -> Result<Option<ApiKeyClient>, StoreError> {
        let mut conn = self.pool.get().await?;
        let row = api_keys::table
            .inner_join(users::table.inner_join(plans::table))
            .filter(api_keys::key_hash.eq(key_hash.as_slice()))
            .filter(api_keys::revoked_at.is_null())
            .select((
                api_keys::id,
                users::id,
                plans::hourly_request_limit,
                plans::per_second_request_limit,
                plans::hourly_ip_request_limit,
            ))
            .first::<(i64, i64, i32, i32, Option<i32>)>(&mut conn)
            .await
            .optional()?;
        Ok(row.map(
            |(api_key_id, user_id, hourly_limit, per_second_limit, hourly_ip_limit)| ApiKeyClient {
                api_key_id,
                user_id,
                hourly_request_limit: hourly_limit.max(0).cast_unsigned(),
                per_second_request_limit: per_second_limit.max(0).cast_unsigned(),
                hourly_ip_request_limit: hourly_ip_limit.map(|limit| limit.max(0).cast_unsigned()),
            },
        ))
    }

    async fn list_active_by_user_id(&self, user_id: i64) -> Result<Vec<ApiKeySummary>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(api_keys::table
            .left_join(
                usage_hourly::table.on(usage_hourly::api_key_id
                    .eq(api_keys::id)
                    .and(usage_hourly::hour_start_at.eq(date_trunc("hour", now)))),
            )
            .filter(api_keys::user_id.eq(user_id))
            .filter(api_keys::revoked_at.is_null())
            .order(api_keys::created_at.asc())
            .select((
                api_keys::id,
                api_keys::prefix,
                api_keys::label,
                api_keys::created_at,
                api_keys::last_used_at,
                usage_hourly::request_count.nullable(),
            ))
            .load::<ApiKeyRow>(&mut conn)
            .await?
            .into_iter()
            .map(|row| ApiKeySummary {
                id: row.id,
                prefix: row.prefix,
                label: row.label,
                created_at: row.created_at,
                last_used_at: row.last_used_at,
                hourly_request_count: i64::from(row.hourly_request_count.unwrap_or(0)),
            })
            .collect())
    }

    async fn find_plan_by_user_id(&self, user_id: i64) -> Result<Option<Plan>, StoreError> {
        let pooled = self.pool.get().await?;
        let conn: &AsyncPgConnection = &pooled;
        let (plan, hourly_request_count) = tokio::try_join!(
            find_plan_row(conn, user_id),
            find_hourly_request_count(conn, user_id)
        )?;
        Ok(plan.map(
            |(name, hourly_request_limit, per_second_request_limit)| Plan {
                name,
                hourly_request_limit,
                per_second_request_limit,
                hourly_request_count: hourly_request_count.unwrap_or(0),
            },
        ))
    }

    async fn create(
        &self,
        user_id: i64,
        api_key: &NewApiKey,
        label: Option<&str>,
        max_active_count: i64,
    ) -> Result<(), ApiKeyError> {
        let mut pooled = self.pool.get().await.map_err(StoreError::from)?;
        let conn: &mut AsyncPgConnection = &mut pooled;
        conn.transaction::<_, ApiKeyError, _>(async |conn| {
            create_with(conn, user_id, api_key, label, max_active_count).await
        })
        .await
    }

    async fn update_revoked_at(&self, user_id: i64, api_key_id: i64) -> Result<bool, StoreError> {
        let mut conn = self.pool.get().await?;
        let revoked = diesel::update(
            api_keys::table
                .filter(api_keys::id.eq(api_key_id))
                .filter(api_keys::user_id.eq(user_id))
                .filter(api_keys::revoked_at.is_null()),
        )
        .set(api_keys::revoked_at.eq(now))
        .execute(&mut conn)
        .await?;
        Ok(revoked > 0)
    }
}
