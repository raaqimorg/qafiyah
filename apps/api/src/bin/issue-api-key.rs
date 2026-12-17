#![expect(
    clippy::print_stdout,
    reason = "the issued API key is this command's output"
)]
#![expect(
    clippy::print_stderr,
    reason = "usage and database errors go to stderr"
)]

use std::time::Duration;

use qafiyah_api::database::PG_ACQUIRE_TIMEOUT_SECONDS;
use qafiyah_api::features::accounts::api_keys::repository::PgApiKeyRepository;
use qafiyah_api::features::accounts::api_keys::service::MAX_ACTIVE_API_KEYS_PER_USER;
use qafiyah_api::features::accounts::api_keys::types::ApiKeyError;
use qafiyah_api::features::accounts::users::repository::PgUserRepository;
use qafiyah_api::features::accounts::{api_keys, users};

#[tokio::main]
async fn main() {
    let mut args = std::env::args().skip(1);
    let Some(email) = args.next() else {
        eprintln!("usage: issue-api-key <email> [label]");
        std::process::exit(2);
    };
    let label = args.next();

    let url = match qafiyah_api::config::accounts_database_url(|name| std::env::var(name).ok()) {
        Ok(url) => url,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    };

    let pool = match qafiyah_api::database::pool(
        &url,
        1,
        Duration::from_secs(PG_ACQUIRE_TIMEOUT_SECONDS),
        qafiyah_api::database::accounts_setup(),
        Duration::ZERO,
    ) {
        Ok(pool) => pool,
        Err(e) => {
            eprintln!("could not connect: {e}");
            std::process::exit(1);
        }
    };

    let user =
        match users::service::upsert_user_by_email(&PgUserRepository::new(pool.clone()), &email)
            .await
        {
            Ok(user) => user,
            Err(e) => {
                eprintln!("could not upsert the user: {e}");
                std::process::exit(1);
            }
        };

    let api_key = match api_keys::service::create_api_key(
        &PgApiKeyRepository::new(pool),
        user.id,
        label.as_deref(),
    )
    .await
    {
        Ok(api_key) => api_key,
        Err(ApiKeyError::TooManyApiKeys) => {
            eprintln!(
                "{} already has {MAX_ACTIVE_API_KEYS_PER_USER} active API keys; revoke one first",
                user.email
            );
            std::process::exit(1);
        }
        Err(e) => {
            eprintln!("could not insert the API key: {e}");
            std::process::exit(1);
        }
    };

    println!("user:    {} (id {})", user.email, user.id);
    println!("prefix:  {}", api_key.prefix);
    println!("API key: {}", api_key.value);
    println!();
    println!("This is the only time the API key is shown. Store it now.");
}
