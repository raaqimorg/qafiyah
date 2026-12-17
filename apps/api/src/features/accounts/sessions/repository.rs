use async_trait::async_trait;
use diesel::dsl::{IntervalDsl, now};
use diesel::prelude::*;
use diesel_async::RunQueryDsl;

use crate::database::accounts_schema::{sessions, users};
use crate::database::{PgPool, StoreError, date_add};
use crate::features::accounts::users::repository::UserRow;
use crate::features::accounts::users::types::User;

#[async_trait]
pub trait SessionRepository: Send + Sync {
    async fn create(
        &self,
        user_id: i64,
        id_hash: &[u8],
        lifetime_days: i64,
    ) -> Result<(), StoreError>;
    async fn find_user_by_id_hash(&self, id_hash: &[u8]) -> Result<Option<User>, StoreError>;
    async fn delete(&self, id_hash: &[u8]) -> Result<(), StoreError>;
    async fn delete_by_user_id(&self, user_id: i64) -> Result<(), StoreError>;
}

pub struct PgSessionRepository {
    pool: PgPool,
}

impl PgSessionRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl SessionRepository for PgSessionRepository {
    async fn create(
        &self,
        user_id: i64,
        id_hash: &[u8],
        lifetime_days: i64,
    ) -> Result<(), StoreError> {
        let mut conn = self.pool.get().await?;
        diesel::delete(sessions::table.filter(sessions::expires_at.le(now)))
            .execute(&mut conn)
            .await?;
        diesel::insert_into(sessions::table)
            .values((
                sessions::id.eq(id_hash),
                sessions::user_id.eq(user_id),
                sessions::expires_at.eq(date_add(now, lifetime_days.days())),
            ))
            .execute(&mut conn)
            .await?;
        Ok(())
    }

    async fn find_user_by_id_hash(&self, id_hash: &[u8]) -> Result<Option<User>, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(sessions::table
            .inner_join(users::table)
            .filter(sessions::id.eq(id_hash))
            .filter(sessions::expires_at.gt(now))
            .select(UserRow::as_select())
            .first::<UserRow>(&mut conn)
            .await
            .optional()?
            .map(User::from))
    }

    async fn delete(&self, id_hash: &[u8]) -> Result<(), StoreError> {
        let mut conn = self.pool.get().await?;
        diesel::delete(sessions::table.filter(sessions::id.eq(id_hash)))
            .execute(&mut conn)
            .await?;
        Ok(())
    }

    async fn delete_by_user_id(&self, user_id: i64) -> Result<(), StoreError> {
        let mut conn = self.pool.get().await?;
        diesel::delete(sessions::table.filter(sessions::user_id.eq(user_id)))
            .execute(&mut conn)
            .await?;
        Ok(())
    }
}
