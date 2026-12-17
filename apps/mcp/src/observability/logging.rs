use opentelemetry_sdk::trace::SdkTracerProvider;
use tracing::subscriber::SetGlobalDefaultError;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::{EnvFilter, Layer};

use crate::config::PRODUCTION_ENVIRONMENT;
use crate::observability::tracing::layer;

pub fn default_directives(environment: &str) -> &'static str {
    if environment == PRODUCTION_ENVIRONMENT {
        "warn,rmcp=error"
    } else {
        "warn,qafiyah_mcp=debug"
    }
}

pub fn init(
    environment: &str,
    traces: Option<&SdkTracerProvider>,
) -> Result<(), SetGlobalDefaultError> {
    let directives = std::env::var("RUST_LOG")
        .ok()
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| default_directives(environment).to_string());
    let lines = tracing_subscriber::fmt::layer()
        .json()
        .flatten_event(true)
        .with_target(false)
        .with_writer(std::io::stdout)
        .with_filter(EnvFilter::new(directives));
    tracing::subscriber::set_global_default(
        tracing_subscriber::registry()
            .with(lines)
            .with(traces.map(layer)),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn production_logs_only_the_apps_warnings_and_every_error() {
        assert_eq!(default_directives("production"), "warn,rmcp=error");
        assert_eq!(default_directives("development"), "warn,qafiyah_mcp=debug");
        assert_eq!(default_directives(""), "warn,qafiyah_mcp=debug");
    }
}
