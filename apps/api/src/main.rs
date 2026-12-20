#![expect(
    clippy::exit,
    reason = "a failed boot exits non-zero before the server starts"
)]

use std::sync::Arc;
use std::time::Duration;

use qafiyah_api::config::Config;
use qafiyah_api::database::{
    PG_ACCOUNTS_POOL_MAX_CONNECTIONS, PG_ACQUIRE_TIMEOUT_SECONDS, PG_CONNECT_RETRY_SECONDS,
    PG_POOL_MAX_CONNECTIONS,
};
use qafiyah_api::observability::sentry;
use qafiyah_api::state::AppState;

#[global_allocator]
static ALLOCATOR: mimalloc::MiMalloc = mimalloc::MiMalloc;

fn main() {
    let traces = qafiyah_api::observability::tracing::from_env();
    if qafiyah_api::observability::logging::init(
        &std::env::var("ENVIRONMENT").unwrap_or_default(),
        traces.as_ref().ok().and_then(Option::as_ref),
    )
    .is_err()
    {
        std::process::exit(1);
    }
    let traces = traces.unwrap_or_else(|e| {
        tracing::warn!(stage = "traces", error = %e, "sending no traces");
        None
    });
    let config = match Config::from_env(8787) {
        Ok(config) => config,
        Err(e) => {
            tracing::error!(stage = "env", error = %e);
            std::process::exit(1);
        }
    };

    if let Some(secret) = &config.cursor_secret {
        qafiyah_api::http::pagination::set_cursor_secret(secret.as_bytes());
    }

    let reporting = sentry::SentryConfig::from_env(config.environment.clone());
    let _guard = sentry::init(&reporting);

    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(e) => {
            tracing::error!(stage = "runtime", error = %e);
            std::process::exit(1);
        }
    };
    runtime.block_on(serve(config));
    if let Some(traces) = traces
        && let Err(e) = traces.shutdown()
    {
        tracing::warn!(stage = "traces", error = %e);
    }
}

async fn serve(config: Config) {
    let corpus = match qafiyah_api::database::pool(
        &config.database_url,
        PG_POOL_MAX_CONNECTIONS,
        Duration::from_secs(PG_ACQUIRE_TIMEOUT_SECONDS),
        qafiyah_api::database::corpus_setup(),
        Duration::from_secs(PG_CONNECT_RETRY_SECONDS),
    ) {
        Ok(pool) => pool,
        Err(e) => {
            tracing::error!(stage = "boot_database", error = %e);
            std::process::exit(1);
        }
    };

    if let Err(e) = qafiyah_api::database::migrate(&config.accounts_database_url).await {
        tracing::error!(
            stage = "migrate",
            error = %e,
            "serving without the accounts migrations, so the account routes may fail"
        );
        sentry::capture_boot_error("migrate", &e);
    }

    let accounts = match qafiyah_api::database::pool(
        &config.accounts_database_url,
        PG_ACCOUNTS_POOL_MAX_CONNECTIONS,
        Duration::from_secs(PG_ACQUIRE_TIMEOUT_SECONDS),
        qafiyah_api::database::accounts_setup(),
        Duration::from_secs(PG_CONNECT_RETRY_SECONDS),
    ) {
        Ok(pool) => pool,
        Err(e) => {
            tracing::error!(stage = "boot_accounts", error = %e);
            std::process::exit(1);
        }
    };

    let metrics = qafiyah_api::observability::metrics::Metrics::default();
    metrics.set_mcp_hourly_request_limit(config.mcp_request_limits.hourly_request_limit);
    let search = match qafiyah_api::features::search::index::TantivyIndex::open(
        std::path::Path::new(&config.search_index_directory),
        std::path::Path::new(&config.search_dictionary_directory),
        metrics.clone(),
    ) {
        Ok(search) => Arc::new(search),
        Err(e) => {
            tracing::error!(stage = "boot_search_index", error = %e);
            std::process::exit(1);
        }
    };

    let listener = match tokio::net::TcpListener::bind(("0.0.0.0", config.port)).await {
        Ok(listener) => listener,
        Err(e) => {
            tracing::error!(stage = "bind", error = %e);
            std::process::exit(1);
        }
    };

    if let Some(port) = config.metrics_port {
        let metrics_listener = match tokio::net::TcpListener::bind(("0.0.0.0", port)).await {
            Ok(listener) => listener,
            Err(e) => {
                tracing::error!(stage = "bind_metrics", error = %e);
                std::process::exit(1);
            }
        };
        let metrics_router = qafiyah_api::observability::metrics::router(metrics.clone());
        tokio::spawn(async move {
            if let Err(e) = axum::serve(metrics_listener, metrics_router).await {
                tracing::error!(stage = "serve_metrics", error = %e);
            }
        });
    }

    tracing::info!(stage = "ready", port = config.port);

    let state = AppState::new(
        corpus,
        accounts.clone(),
        search,
        config.static_api_keys,
        config.anonymous_hourly_request_limit,
        config.mcp_request_limits,
        metrics,
    )
    .with_trusted_proxies(config.trusted_proxies);
    qafiyah_api::rate_limit::layer::spawn_window_sweeper(state.limiter.clone());
    let usage = state.usage.clone();
    let usage_repository: Arc<
        dyn qafiyah_api::features::accounts::usage::repository::UsageRepository,
    > = Arc::new(
        qafiyah_api::features::accounts::usage::repository::PgUsageRepository::new(accounts),
    );
    qafiyah_api::features::accounts::usage::service::spawn_usage_flusher(
        usage.clone(),
        usage_repository.clone(),
    );

    let app = qafiyah_api::app(state);
    let served = qafiyah_api::serve(listener, app, qafiyah_api::shutdown_signal()).await;
    if let Err(e) = usage.flush_to(usage_repository.as_ref()).await {
        tracing::error!(stage = "usage_flush", error = %e);
    }
    match served {
        Ok(()) => tracing::info!(stage = "stopped"),
        Err(e) => {
            tracing::error!(stage = "serve", error = %e);
            std::process::exit(1);
        }
    }
}
