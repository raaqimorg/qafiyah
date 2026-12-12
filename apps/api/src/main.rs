#![expect(
    clippy::exit,
    reason = "a failed boot exits non-zero before the server starts"
)]

use std::sync::Arc;
use std::time::Duration;

use qafiyah_api::config::Config;
use qafiyah_api::constants::{
    PG_ACCOUNTS_POOL_MAX_CONNECTIONS, PG_ACQUIRE_TIMEOUT_SECONDS, PG_CONNECT_RETRY_SECONDS,
    PG_POOL_MAX_CONNECTIONS,
};
use qafiyah_api::es::client::Es;
use qafiyah_api::sentry;
use qafiyah_api::state::AppState;

#[global_allocator]
static ALLOCATOR: mimalloc::MiMalloc = mimalloc::MiMalloc;

fn main() {
    let traces = qafiyah_api::traces::from_env();
    if qafiyah_api::log::init(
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

    let reporting = sentry::Config::from_env(config.environment.clone());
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
    let pg = match qafiyah_api::db::pool(
        &config.database_url,
        PG_POOL_MAX_CONNECTIONS,
        Duration::from_secs(PG_ACQUIRE_TIMEOUT_SECONDS),
        qafiyah_api::db::corpus_setup(),
        Duration::from_secs(PG_CONNECT_RETRY_SECONDS),
    ) {
        Ok(pool) => pool,
        Err(e) => {
            tracing::error!(stage = "boot_db", error = %e);
            std::process::exit(1);
        }
    };

    if let Err(e) = qafiyah_api::db::migrate(&config.database_url_accounts).await {
        tracing::error!(stage = "migrate", error = %e);
        std::process::exit(1);
    }

    let accounts = match qafiyah_api::db::pool(
        &config.database_url_accounts,
        PG_ACCOUNTS_POOL_MAX_CONNECTIONS,
        Duration::from_secs(PG_ACQUIRE_TIMEOUT_SECONDS),
        qafiyah_api::db::accounts_setup(),
        Duration::from_secs(PG_CONNECT_RETRY_SECONDS),
    ) {
        Ok(pool) => pool,
        Err(e) => {
            tracing::error!(stage = "boot_accounts", error = %e);
            std::process::exit(1);
        }
    };

    let metrics = qafiyah_api::metrics::Metrics::default();
    metrics.set_mcp_hourly_limit(config.mcp.requests);
    let es = match Es::new(&config.elasticsearch_url, metrics.clone()) {
        Ok(es) => es,
        Err(e) => {
            tracing::error!(stage = "boot_es", error = %e);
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
        tokio::spawn(
            axum::serve(
                metrics_listener,
                qafiyah_api::metrics::router(metrics.clone()),
            )
            .into_future(),
        );
    }

    tracing::info!(stage = "ready", port = config.port);

    let state = AppState::new(
        pg,
        accounts.clone(),
        es,
        config.keys,
        config.anon_requests,
        config.mcp,
        metrics,
    )
    .with_trusted_proxies(config.trusted_proxies);
    let state = match &config.search {
        qafiyah_api::config::SearchEngine::Elasticsearch => state,
        qafiyah_api::config::SearchEngine::Tantivy {
            index_dir,
            dictionary_dir,
        } => match qafiyah_api::search_index::Tantivy::open(
            std::path::Path::new(index_dir),
            std::path::Path::new(dictionary_dir),
            state.metrics.clone(),
        ) {
            Ok(tantivy) => state.with_search(Arc::new(tantivy)),
            Err(e) => {
                tracing::error!(stage = "boot_search_index", error = %e);
                std::process::exit(1);
            }
        },
    };
    qafiyah_api::rate_limit::sweeper(state.limiter.clone());
    qafiyah_api::accounts::usage::flusher(
        state.usage.clone(),
        Arc::new(qafiyah_api::db::usage::PgUsage::new(accounts)),
    );

    let app = qafiyah_api::app(state);
    match qafiyah_api::serve(listener, app, qafiyah_api::shutdown_signal()).await {
        Ok(()) => tracing::info!(stage = "stopped"),
        Err(e) => {
            tracing::error!(stage = "serve", error = %e);
            std::process::exit(1);
        }
    }
}
