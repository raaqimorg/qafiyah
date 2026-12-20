use ipnet::IpNet;

use crate::features::accounts::api_keys::static_api_keys::StaticApiKeys;
use crate::rate_limit::buckets::McpRequestLimits;

pub const DEFAULT_ANONYMOUS_HOURLY_REQUEST_LIMIT: u32 = 60;
pub const DEVELOPMENT_ANONYMOUS_HOURLY_REQUEST_LIMIT: u32 = 1_000_000;
pub const DEFAULT_MCP_HOURLY_REQUEST_LIMIT: u32 = 20_000;
pub const DEFAULT_MCP_PER_SECOND_REQUEST_LIMIT: u32 = 20;
pub const DEFAULT_MCP_HOURLY_IP_REQUEST_LIMIT: u32 = 600;
pub const DEVELOPMENT_MCP_HOURLY_REQUEST_LIMIT: u32 = 1_000_000;
pub const DEVELOPMENT_MCP_PER_SECOND_REQUEST_LIMIT: u32 = 1_000_000;
pub const DEVELOPMENT_MCP_HOURLY_IP_REQUEST_LIMIT: u32 = 1_000_000;
pub const UNKNOWN_ENVIRONMENT: &str = "unknown";
pub const PRODUCTION_ENVIRONMENT: &str = "production";

pub struct Config {
    pub database_url: String,
    pub accounts_database_url: String,
    pub search_index_directory: String,
    pub search_dictionary_directory: String,
    pub port: u16,
    pub metrics_port: Option<u16>,
    pub environment: String,
    pub static_api_keys: StaticApiKeys,
    pub anonymous_hourly_request_limit: u32,
    pub mcp_request_limits: McpRequestLimits,
    pub trusted_proxies: Vec<IpNet>,
    pub cursor_secret: Option<String>,
}

fn required_in_production(
    name: &str,
    value: Option<String>,
    environment: &str,
) -> Result<Option<String>, String> {
    if environment == PRODUCTION_ENVIRONMENT && value.as_deref().is_none_or(str::is_empty) {
        return Err(format!("{name} is required when ENVIRONMENT=production"));
    }
    Ok(value)
}

fn request_limit(
    configured: Option<&str>,
    environment: &str,
    production: u32,
    otherwise: u32,
) -> u32 {
    if let Some(value) = configured.and_then(|v| v.parse().ok()) {
        return value;
    }
    if environment == PRODUCTION_ENVIRONMENT {
        production
    } else {
        otherwise
    }
}

fn anonymous_hourly_request_limit(configured: Option<&str>, environment: &str) -> u32 {
    request_limit(
        configured,
        environment,
        DEFAULT_ANONYMOUS_HOURLY_REQUEST_LIMIT,
        DEVELOPMENT_ANONYMOUS_HOURLY_REQUEST_LIMIT,
    )
}

fn trusted_proxies(value: Option<&str>, environment: &str) -> Result<Vec<IpNet>, String> {
    let ranges = value
        .unwrap_or_default()
        .split(',')
        .map(str::trim)
        .filter(|range| !range.is_empty())
        .map(|range| {
            range.parse::<IpNet>().map_err(|_| {
                format!(
                    "TRUSTED_PROXIES must be a comma-separated list of CIDR ranges, not {range}"
                )
            })
        })
        .collect::<Result<Vec<_>, _>>()?;
    if environment == PRODUCTION_ENVIRONMENT && ranges.is_empty() {
        return Err("TRUSTED_PROXIES is required when ENVIRONMENT=production".to_string());
    }
    Ok(ranges)
}

pub fn accounts_database_url(lookup: impl Fn(&str) -> Option<String>) -> Result<String, String> {
    lookup("ACCOUNTS_DATABASE_URL").ok_or_else(|| "ACCOUNTS_DATABASE_URL is required".to_string())
}

impl Config {
    pub fn from_env(default_port: u16) -> Result<Self, String> {
        Self::from_vars(|name| std::env::var(name).ok(), default_port)
    }

    pub fn from_vars(
        lookup: impl Fn(&str) -> Option<String>,
        default_port: u16,
    ) -> Result<Self, String> {
        let environment = lookup("ENVIRONMENT").unwrap_or_else(|| UNKNOWN_ENVIRONMENT.to_string());
        let internal_key = required_in_production(
            "STATIC_API_KEY_INTERNAL",
            lookup("STATIC_API_KEY_INTERNAL"),
            &environment,
        )?;
        let full_key = required_in_production(
            "STATIC_API_KEY_FULL",
            lookup("STATIC_API_KEY_FULL"),
            &environment,
        )?;
        let mcp_key = required_in_production(
            "STATIC_API_KEY_MCP",
            lookup("STATIC_API_KEY_MCP"),
            &environment,
        )?;
        let cursor_secret =
            required_in_production("CURSOR_SECRET", lookup("CURSOR_SECRET"), &environment)?;
        let trusted_proxies = trusted_proxies(lookup("TRUSTED_PROXIES").as_deref(), &environment)?;
        let required = |name: &str| lookup(name).ok_or_else(|| format!("{name} is required"));
        let metrics_port = lookup("METRICS_PORT")
            .map(|value| {
                value
                    .parse::<u16>()
                    .map_err(|_| "METRICS_PORT must be a port number".to_string())
            })
            .transpose()?;
        Ok(Self {
            database_url: required("DATABASE_URL")?,
            accounts_database_url: accounts_database_url(&lookup)?,
            search_index_directory: required("SEARCH_INDEX_DIR")?,
            search_dictionary_directory: required("SEARCH_DICTIONARY_DIR")?,
            port: lookup("PORT")
                .and_then(|v| v.parse().ok())
                .unwrap_or(default_port),
            metrics_port,
            static_api_keys: StaticApiKeys::new(internal_key, full_key).with_mcp_key(mcp_key),
            anonymous_hourly_request_limit: anonymous_hourly_request_limit(
                lookup("ANONYMOUS_HOURLY_REQUEST_LIMIT").as_deref(),
                &environment,
            ),
            mcp_request_limits: McpRequestLimits {
                hourly_request_limit: request_limit(
                    lookup("MCP_HOURLY_REQUEST_LIMIT").as_deref(),
                    &environment,
                    DEFAULT_MCP_HOURLY_REQUEST_LIMIT,
                    DEVELOPMENT_MCP_HOURLY_REQUEST_LIMIT,
                ),
                per_second_request_limit: request_limit(
                    lookup("MCP_PER_SECOND_REQUEST_LIMIT").as_deref(),
                    &environment,
                    DEFAULT_MCP_PER_SECOND_REQUEST_LIMIT,
                    DEVELOPMENT_MCP_PER_SECOND_REQUEST_LIMIT,
                ),
                hourly_ip_request_limit: request_limit(
                    lookup("MCP_HOURLY_IP_REQUEST_LIMIT").as_deref(),
                    &environment,
                    DEFAULT_MCP_HOURLY_IP_REQUEST_LIMIT,
                    DEVELOPMENT_MCP_HOURLY_IP_REQUEST_LIMIT,
                ),
            },
            trusted_proxies,
            cursor_secret,
            environment,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn production_refuses_a_missing_or_empty_static_api_key() {
        assert!(required_in_production("K", None, PRODUCTION_ENVIRONMENT).is_err());
        assert!(required_in_production("K", Some(String::new()), PRODUCTION_ENVIRONMENT).is_err());
        assert_eq!(
            required_in_production("K", Some("key".into()), PRODUCTION_ENVIRONMENT),
            Ok(Some("key".into()))
        );
    }

    #[test]
    fn outside_production_a_missing_static_api_key_is_allowed() {
        assert_eq!(required_in_production("K", None, "development"), Ok(None));
    }

    #[test]
    fn production_gets_the_strict_default_and_dev_does_not() {
        assert_eq!(
            anonymous_hourly_request_limit(None, PRODUCTION_ENVIRONMENT),
            DEFAULT_ANONYMOUS_HOURLY_REQUEST_LIMIT
        );
        assert_eq!(
            anonymous_hourly_request_limit(None, "development"),
            DEVELOPMENT_ANONYMOUS_HOURLY_REQUEST_LIMIT
        );
        assert_eq!(
            anonymous_hourly_request_limit(None, UNKNOWN_ENVIRONMENT),
            DEVELOPMENT_ANONYMOUS_HOURLY_REQUEST_LIMIT
        );
    }

    #[test]
    fn an_explicit_value_wins_in_every_environment() {
        assert_eq!(
            anonymous_hourly_request_limit(Some("7"), PRODUCTION_ENVIRONMENT),
            7
        );
        assert_eq!(anonymous_hourly_request_limit(Some("7"), "development"), 7);
    }

    #[test]
    fn an_unparsable_value_falls_back_to_the_environment_default() {
        assert_eq!(
            anonymous_hourly_request_limit(Some("many"), PRODUCTION_ENVIRONMENT),
            DEFAULT_ANONYMOUS_HOURLY_REQUEST_LIMIT
        );
    }

    fn vars<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |name| {
            pairs
                .iter()
                .find(|(n, _)| *n == name)
                .map(|(_, v)| (*v).to_string())
        }
    }

    #[test]
    fn every_url_is_required_and_the_port_defaults() {
        let config = Config::from_vars(
            vars(&[
                ("DATABASE_URL", "postgres://a"),
                ("ACCOUNTS_DATABASE_URL", "postgres://b"),
                ("SEARCH_INDEX_DIR", "/index"),
                ("SEARCH_DICTIONARY_DIR", "/dictionary"),
            ]),
            8787,
        )
        .expect("a dev config");
        assert_eq!(config.port, 8787);
        assert_eq!(config.environment, UNKNOWN_ENVIRONMENT);
        assert_eq!(
            config.anonymous_hourly_request_limit,
            DEVELOPMENT_ANONYMOUS_HOURLY_REQUEST_LIMIT
        );
        assert!(!config.static_api_keys.is_unlimited(Some("anything")));
        for missing in [
            "DATABASE_URL",
            "ACCOUNTS_DATABASE_URL",
            "SEARCH_INDEX_DIR",
            "SEARCH_DICTIONARY_DIR",
        ] {
            let pairs: Vec<(&str, &str)> = [
                ("DATABASE_URL", "x"),
                ("ACCOUNTS_DATABASE_URL", "y"),
                ("SEARCH_INDEX_DIR", "/index"),
                ("SEARCH_DICTIONARY_DIR", "/dictionary"),
            ]
            .into_iter()
            .filter(|(n, _)| *n != missing)
            .collect();
            let error = Config::from_vars(vars(&pairs), 1).err().expect("an error");
            assert_eq!(error, format!("{missing} is required"));
        }
    }

    #[test]
    fn production_requires_both_static_api_keys_and_applies_the_strict_anonymous_default() {
        let base = [
            ("DATABASE_URL", "x"),
            ("ACCOUNTS_DATABASE_URL", "y"),
            ("SEARCH_INDEX_DIR", "/index"),
            ("SEARCH_DICTIONARY_DIR", "/dictionary"),
            ("ENVIRONMENT", "production"),
            ("CURSOR_SECRET", "c"),
        ];
        assert_eq!(
            Config::from_vars(vars(&base), 1).err(),
            Some("STATIC_API_KEY_INTERNAL is required when ENVIRONMENT=production".into())
        );
        let mut with_internal = base.to_vec();
        with_internal.push(("STATIC_API_KEY_INTERNAL", "i"));
        assert_eq!(
            Config::from_vars(vars(&with_internal), 1).err(),
            Some("STATIC_API_KEY_FULL is required when ENVIRONMENT=production".into())
        );
        with_internal.push(("STATIC_API_KEY_FULL", "f"));
        with_internal.push(("STATIC_API_KEY_MCP", "m"));
        with_internal.push(("TRUSTED_PROXIES", "172.27.0.0/24"));
        with_internal.push(("PORT", "not-a-port"));
        let config = Config::from_vars(vars(&with_internal), 8787).expect("a prod config");
        assert_eq!(
            config.anonymous_hourly_request_limit,
            DEFAULT_ANONYMOUS_HOURLY_REQUEST_LIMIT
        );
        assert_eq!(config.port, 8787, "an unparsable PORT falls back");
        assert!(
            config.static_api_keys.is_internal(Some("i"))
                && config.static_api_keys.is_unlimited(Some("f"))
        );
    }

    const PRODUCTION_VARS: [(&str, &str); 9] = [
        ("DATABASE_URL", "x"),
        ("ACCOUNTS_DATABASE_URL", "y"),
        ("SEARCH_INDEX_DIR", "/index"),
        ("SEARCH_DICTIONARY_DIR", "/dictionary"),
        ("ENVIRONMENT", "production"),
        ("CURSOR_SECRET", "c"),
        ("STATIC_API_KEY_INTERNAL", "i"),
        ("STATIC_API_KEY_FULL", "f"),
        ("TRUSTED_PROXIES", "172.27.0.0/24"),
    ];

    #[test]
    fn production_refuses_a_missing_or_blank_trusted_proxy_list() {
        for value in [None, Some(" , ")] {
            let pairs: Vec<(&str, &str)> = PRODUCTION_VARS
                .into_iter()
                .filter(|(name, _)| *name != "TRUSTED_PROXIES")
                .chain([("STATIC_API_KEY_MCP", "m")])
                .chain(value.map(|value| ("TRUSTED_PROXIES", value)))
                .collect();
            assert_eq!(
                Config::from_vars(vars(&pairs), 1).err(),
                Some("TRUSTED_PROXIES is required when ENVIRONMENT=production".into()),
                "{value:?}"
            );
        }
    }

    #[test]
    fn trusted_proxies_are_a_comma_separated_list_of_cidr_ranges() {
        let base = [
            ("DATABASE_URL", "x"),
            ("ACCOUNTS_DATABASE_URL", "y"),
            ("SEARCH_INDEX_DIR", "/index"),
            ("SEARCH_DICTIONARY_DIR", "/dictionary"),
        ];
        let unset = Config::from_vars(vars(&base), 1).expect("a dev config");
        assert!(unset.trusted_proxies.is_empty());
        let mut listed = base.to_vec();
        listed.push(("TRUSTED_PROXIES", "172.27.0.0/24, 2001:db8::/32"));
        let config = Config::from_vars(vars(&listed), 1).expect("a config");
        assert_eq!(
            config.trusted_proxies,
            vec![
                "172.27.0.0/24".parse::<IpNet>().expect("a network"),
                "2001:db8::/32".parse::<IpNet>().expect("a network"),
            ]
        );
        for bad in ["172.27.0.0/33", "nonsense"] {
            let mut pairs = base.to_vec();
            pairs.push(("TRUSTED_PROXIES", bad));
            let error = Config::from_vars(vars(&pairs), 1).err().expect("a refusal");
            assert!(error.contains("TRUSTED_PROXIES"), "{error}");
        }
    }

    #[test]
    fn production_refuses_a_missing_cursor_secret() {
        let mut pairs = PRODUCTION_VARS.to_vec();
        pairs.retain(|(name, _)| *name != "CURSOR_SECRET");
        pairs.push(("STATIC_API_KEY_MCP", "m"));
        assert_eq!(
            Config::from_vars(vars(&pairs), 1).err(),
            Some("CURSOR_SECRET is required when ENVIRONMENT=production".into())
        );
    }

    #[test]
    fn production_refuses_a_missing_mcp_static_api_key() {
        assert_eq!(
            Config::from_vars(vars(&PRODUCTION_VARS), 1).err(),
            Some("STATIC_API_KEY_MCP is required when ENVIRONMENT=production".into())
        );
        let mut with_mcp_key = PRODUCTION_VARS.to_vec();
        with_mcp_key.push(("STATIC_API_KEY_MCP", "m"));
        let config = Config::from_vars(vars(&with_mcp_key), 1).expect("a prod config");
        assert!(config.static_api_keys.is_mcp(Some("m")));
    }

    #[test]
    fn the_mcp_request_limits_are_strict_in_production_unlimited_elsewhere_and_overridable() {
        let mut production = PRODUCTION_VARS.to_vec();
        production.push(("STATIC_API_KEY_MCP", "m"));
        let strict = Config::from_vars(vars(&production), 1).expect("a prod config");
        assert_eq!(
            strict.mcp_request_limits,
            McpRequestLimits {
                hourly_request_limit: DEFAULT_MCP_HOURLY_REQUEST_LIMIT,
                per_second_request_limit: DEFAULT_MCP_PER_SECOND_REQUEST_LIMIT,
                hourly_ip_request_limit: DEFAULT_MCP_HOURLY_IP_REQUEST_LIMIT,
            }
        );
        assert_eq!(
            strict.mcp_request_limits,
            McpRequestLimits {
                hourly_request_limit: 20_000,
                per_second_request_limit: 20,
                hourly_ip_request_limit: 600,
            }
        );

        let dev = Config::from_vars(
            vars(&[
                ("DATABASE_URL", "x"),
                ("ACCOUNTS_DATABASE_URL", "y"),
                ("SEARCH_INDEX_DIR", "/index"),
                ("SEARCH_DICTIONARY_DIR", "/dictionary"),
            ]),
            1,
        )
        .expect("a dev config");
        assert_eq!(
            dev.mcp_request_limits,
            McpRequestLimits {
                hourly_request_limit: DEVELOPMENT_MCP_HOURLY_REQUEST_LIMIT,
                per_second_request_limit: DEVELOPMENT_MCP_PER_SECOND_REQUEST_LIMIT,
                hourly_ip_request_limit: DEVELOPMENT_MCP_HOURLY_IP_REQUEST_LIMIT,
            }
        );

        production.push(("MCP_HOURLY_REQUEST_LIMIT", "500"));
        production.push(("MCP_PER_SECOND_REQUEST_LIMIT", "5"));
        production.push(("MCP_HOURLY_IP_REQUEST_LIMIT", "50"));
        let explicit = Config::from_vars(vars(&production), 1).expect("a prod config");
        assert_eq!(
            explicit.mcp_request_limits,
            McpRequestLimits {
                hourly_request_limit: 500,
                per_second_request_limit: 5,
                hourly_ip_request_limit: 50,
            }
        );
    }

    #[test]
    fn an_explicit_anonymous_request_limit_and_port_are_honored() {
        let config = Config::from_vars(
            vars(&[
                ("DATABASE_URL", "x"),
                ("ACCOUNTS_DATABASE_URL", "y"),
                ("SEARCH_INDEX_DIR", "/index"),
                ("SEARCH_DICTIONARY_DIR", "/dictionary"),
                ("ANONYMOUS_HOURLY_REQUEST_LIMIT", "40"),
                ("PORT", "9000"),
            ]),
            1,
        )
        .expect("a config");
        assert_eq!(config.anonymous_hourly_request_limit, 40);
        assert_eq!(config.port, 9000);
    }

    #[test]
    fn the_metrics_port_is_optional_but_never_silently_wrong() {
        let base = [
            ("DATABASE_URL", "x"),
            ("ACCOUNTS_DATABASE_URL", "y"),
            ("SEARCH_INDEX_DIR", "/index"),
            ("SEARCH_DICTIONARY_DIR", "/dictionary"),
        ];
        let unset = Config::from_vars(vars(&base), 1).expect("a config");
        assert_eq!(unset.metrics_port, None);
        let mut set = base.to_vec();
        set.push(("METRICS_PORT", "9464"));
        assert_eq!(
            Config::from_vars(vars(&set), 1)
                .expect("a config")
                .metrics_port,
            Some(9464)
        );
        let mut bad = base.to_vec();
        bad.push(("METRICS_PORT", "nine"));
        assert_eq!(
            Config::from_vars(vars(&bad), 1).err(),
            Some("METRICS_PORT must be a port number".into())
        );
    }
}
