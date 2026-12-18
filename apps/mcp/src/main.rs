#![expect(
    clippy::exit,
    reason = "a failed boot exits non-zero before the server starts"
)]

use std::sync::Arc;
use std::time::Duration;

use qafiyah_mcp::api::{API_CALL_TIMEOUT_SECONDS, ApiClient};
use qafiyah_mcp::config::Config;
use qafiyah_mcp::observability::metrics::Metrics;
use qafiyah_mcp::tools::McpServer;
use qafiyah_mcp::tools::poems::MAX_POEM_CHARACTER_COUNT;
use qafiyah_mcp::tools::results::SiteUrl;

fn main() {
    let traces = qafiyah_mcp::observability::tracing::from_env();
    if qafiyah_mcp::observability::logging::init(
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
    let config = match Config::from_env() {
        Ok(config) => config,
        Err(e) => {
            tracing::error!(stage = "env", error = %e);
            std::process::exit(1);
        }
    };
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
    runtime.block_on(run(config));
    if let Some(traces) = traces
        && let Err(e) = traces.shutdown()
    {
        tracing::warn!(stage = "traces", error = %e);
    }
}

async fn run(config: Config) {
    let metrics = Metrics::default();
    let api_client = match ApiClient::new(
        &config.internal_api_url,
        config.static_api_key.clone(),
        Duration::from_secs(API_CALL_TIMEOUT_SECONDS),
    ) {
        Ok(api_client) => api_client,
        Err(e) => {
            tracing::error!(stage = "boot_api_client", error = %e);
            std::process::exit(1);
        }
    };
    let server = McpServer::new(
        api_client,
        Arc::from(config.trusted_proxies.clone()),
        metrics.clone(),
        SiteUrl::new(&config.site_url),
        MAX_POEM_CHARACTER_COUNT,
    );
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
        let metrics_router = qafiyah_mcp::observability::metrics::router(metrics);
        tokio::spawn(async move {
            if let Err(e) = axum::serve(metrics_listener, metrics_router).await {
                tracing::error!(stage = "serve_metrics", error = %e);
            }
        });
    }

    tracing::info!(stage = "ready", port = config.port);

    let app = qafiyah_mcp::app(server, &config.allowed_hosts);
    match qafiyah_mcp::serve(listener, app, qafiyah_mcp::shutdown_signal()).await {
        Ok(()) => tracing::info!(stage = "stopped"),
        Err(e) => {
            tracing::error!(stage = "serve", error = %e);
            std::process::exit(1);
        }
    }
}
