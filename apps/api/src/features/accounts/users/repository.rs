use async_trait::async_trait;
use diesel::prelude::*;
use diesel::upsert::excluded;
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};

use crate::database::accounts_schema::{identities, users};
use crate::database::{PgPool, StoreError, coalesce, lower};
use crate::features::accounts::users::types::{Identity, User, UserError};

#[async_trait]
pub trait UserRepository: Send + Sync {
    async fn upsert(&self, identity: &Identity, email: &str) -> Result<User, UserError>;
    async fn upsert_by_email(&self, email: &str) -> Result<User, StoreError>;
}

pub struct PgUserRepository {
    pool: PgPool,
}

impl PgUserRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[derive(Queryable, Selectable)]
#[diesel(table_name = users, check_for_backend(diesel::pg::Pg))]
pub struct UserRow {
    id: i64,
    email: String,
    display_name: Option<String>,
    avatar_url: Option<String>,
}

impl From<UserRow> for User {
    fn from(row: UserRow) -> Self {
        User {
            id: row.id,
            email: row.email,
            display_name: row.display_name,
            avatar_url: row.avatar_url,
        }
    }
}

impl From<diesel::result::Error> for UserError {
    fn from(error: diesel::result::Error) -> Self {
        UserError::Store(error.into())
    }
}

async fn upsert_with(
    conn: &mut AsyncPgConnection,
    identity: &Identity,
    email: &str,
) -> Result<User, UserError> {
    let linked = identities::table
        .filter(identities::provider.eq(&identity.provider))
        .filter(identities::provider_user_id.eq(&identity.provider_user_id))
        .select(identities::user_id)
        .first::<i64>(&mut *conn)
        .await
        .optional()?;

    let user = if let Some(user_id) = linked {
        let taken = users::table
            .filter(lower(users::email).eq(email))
            .filter(users::id.ne(user_id))
            .select(users::id)
            .first::<i64>(&mut *conn)
            .await
            .optional()?;
        if taken.is_some() {
            return Err(UserError::EmailTaken);
        }
        diesel::update(users::table.find(user_id))
            .set((
                users::email.eq(email),
                users::display_name.eq(coalesce(
                    identity.display_name.as_deref(),
                    users::display_name,
                )),
                users::avatar_url.eq(coalesce(identity.avatar_url.as_deref(), users::avatar_url)),
            ))
            .returning(UserRow::as_returning())
            .get_result::<UserRow>(&mut *conn)
            .await?
    } else {
        let claimed = identities::table
            .inner_join(users::table)
            .filter(lower(users::email).eq(email))
            .select(identities::user_id)
            .first::<i64>(&mut *conn)
            .await
            .optional()?;
        if claimed.is_some() {
            return Err(UserError::EmailTaken);
        }
        diesel::insert_into(users::table)
            .values((
                users::email.eq(email),
                users::display_name.eq(identity.display_name.as_deref()),
                users::avatar_url.eq(identity.avatar_url.as_deref()),
            ))
            .on_conflict(users::email)
            .do_update()
            .set((
                users::display_name
                    .eq(coalesce(excluded(users::display_name), users::display_name)),
                users::avatar_url.eq(coalesce(excluded(users::avatar_url), users::avatar_url)),
            ))
            .returning(UserRow::as_returning())
            .get_result::<UserRow>(&mut *conn)
            .await?
    };

    diesel::insert_into(identities::table)
        .values((
            identities::provider.eq(&identity.provider),
            identities::provider_user_id.eq(&identity.provider_user_id),
            identities::user_id.eq(user.id),
        ))
        .on_conflict((identities::provider, identities::provider_user_id))
        .do_update()
        .set(identities::user_id.eq(excluded(identities::user_id)))
        .execute(&mut *conn)
        .await?;
    Ok(user.into())
}

#[async_trait]
impl UserRepository for PgUserRepository {
    async fn upsert(&self, identity: &Identity, email: &str) -> Result<User, UserError> {
        let mut pooled = self.pool.get().await.map_err(StoreError::from)?;
        let conn: &mut AsyncPgConnection = &mut pooled;
        conn.transaction::<_, UserError, _>(async |conn| upsert_with(conn, identity, email).await)
            .await
    }

    async fn upsert_by_email(&self, email: &str) -> Result<User, StoreError> {
        let mut conn = self.pool.get().await?;
        Ok(diesel::insert_into(users::table)
            .values(users::email.eq(email))
            .on_conflict(users::email)
            .do_update()
            .set(users::email.eq(excluded(users::email)))
            .returning(UserRow::as_returning())
            .get_result::<UserRow>(&mut conn)
            .await?
            .into())
    }
}
