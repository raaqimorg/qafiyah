use crate::config::PRODUCTION_ENVIRONMENT;
use crate::http::error::AppError;

pub struct SentryConfig {
    pub dsn: Option<String>,
    pub environment: String,
    pub release: Option<String>,
}

fn non_empty(value: Option<String>) -> Option<String> {
    value.filter(|v| !v.is_empty())
}

impl SentryConfig {
    pub fn from_env(environment: String) -> Self {
        Self {
            dsn: non_empty(std::env::var("SENTRY_DSN").ok()),
            environment,
            release: non_empty(std::env::var("SENTRY_RELEASE").ok()),
        }
    }

    fn is_enabled(&self) -> bool {
        self.dsn.is_some() && self.environment == PRODUCTION_ENVIRONMENT
    }
}

#[must_use]
pub fn init(config: &SentryConfig) -> Option<sentry::ClientInitGuard> {
    if !config.is_enabled() {
        return None;
    }
    let dsn = config.dsn.as_ref()?;
    let mut options = sentry::ClientOptions::default();
    options.release = config.release.clone().map(Into::into);
    options.environment = Some(config.environment.clone().into());
    Some(sentry::init((dsn.as_str(), options)))
}

pub fn capture(error: &AppError, error_code: &str, method: &str, path: &str) {
    sentry::with_scope(
        |scope| {
            scope.set_tag("error_code", error_code);
            scope.set_tag("method", method);
            scope.set_tag("path", path);
        },
        || sentry::capture_error(error),
    );
}

pub fn capture_boot_error(stage: &str, error: &str) {
    sentry::with_scope(
        |scope| scope.set_tag("stage", stage),
        || sentry::capture_message(error, sentry::Level::Error),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(dsn: Option<&str>, environment: &str) -> SentryConfig {
        SentryConfig {
            dsn: dsn.map(str::to_string),
            environment: environment.to_string(),
            release: None,
        }
    }

    #[test]
    fn reporting_needs_a_dsn_and_production() {
        assert!(config(Some("https://key@example.test/1"), "production").is_enabled());
        assert!(!config(Some("https://key@example.test/1"), "development").is_enabled());
        assert!(!config(Some("https://key@example.test/1"), "unknown").is_enabled());
        assert!(!config(None, "production").is_enabled());
    }

    #[test]
    fn an_empty_dsn_is_no_dsn() {
        assert_eq!(non_empty(None), None);
        assert_eq!(non_empty(Some(String::new())), None);
        assert_eq!(non_empty(Some("dsn".into())), Some("dsn".into()));
    }
}
