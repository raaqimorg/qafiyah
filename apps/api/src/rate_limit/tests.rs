use std::net::SocketAddr;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::ConnectInfo;
use axum::http::{HeaderValue, Request, StatusCode};

use crate::features::accounts::api_keys::static_api_keys::StaticApiKeys;
use crate::rate_limit::buckets::{
    McpRequestLimits, SECONDS_PER_HOUR, VISITOR_HOURLY_REQUEST_LIMIT,
};
use crate::state::AppState;
use crate::test_support::{FakeSearchIndex, request, send_request, state_with};

fn app(search_index: &Arc<FakeSearchIndex>, anonymous_hourly_request_limit: u32) -> axum::Router {
    crate::app(
        state_with(
            search_index,
            StaticApiKeys::new(Some("internal".into()), Some("full".into())),
            anonymous_hourly_request_limit,
        )
        .with_trusted_proxies(vec!["172.26.0.0/24".parse().expect("a network")]),
    )
}

fn request_from_ip(path: &str, ip: &str, api_key: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder().uri(path).header("cf-connecting-ip", ip);
    if let Some(api_key) = api_key {
        builder = builder.header("x-api-key", api_key);
    }
    builder.body(Body::empty()).expect("a request")
}

fn request_from_peer(peer: &str, claimed_ip: &str, api_key: Option<&str>) -> Request<Body> {
    let mut request = request_from_ip("/v1/openapi.json", claimed_ip, api_key);
    let address: SocketAddr = format!("{peer}:40000").parse().expect("a socket address");
    request.extensions_mut().insert(ConnectInfo(address));
    request
}

fn request_without_ip(path: &str, api_key: &str) -> Request<Body> {
    Request::builder()
        .uri(path)
        .header("x-api-key", api_key)
        .body(Body::empty())
        .expect("a request")
}

#[tokio::test]
async fn anonymous_clients_are_counted_per_ip_and_refused_at_the_request_limit() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 2);
    let first = send_request(
        app.clone(),
        request_from_ip("/v1/openapi.json", "203.0.113.1", None),
    )
    .await;
    assert_eq!(first.status, StatusCode::OK);
    assert_eq!(first.header("x-ratelimit-limit"), Some("2"));
    assert_eq!(first.header("x-ratelimit-remaining"), Some("1"));
    let reset: i64 = first
        .header("x-ratelimit-reset")
        .expect("x-ratelimit-reset")
        .parse()
        .expect("seconds");
    let now = i64::try_from(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("after the epoch")
            .as_secs(),
    )
    .expect("fits i64");
    assert!(
        reset > now && reset <= now.saturating_add(SECONDS_PER_HOUR),
        "the reset is within one window of now: {reset} against {now}"
    );
    let second = send_request(
        app.clone(),
        request_from_ip("/v1/openapi.json", "203.0.113.1", None),
    )
    .await;
    assert_eq!(second.header("x-ratelimit-remaining"), Some("0"));
    let third = send_request(
        app.clone(),
        request_from_ip("/v1/openapi.json", "203.0.113.1", None),
    )
    .await;
    assert_eq!(third.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(
        third.header("content-type"),
        Some("application/problem+json")
    );
    assert_eq!(third.header("cache-control"), Some("no-store"));
    assert_eq!(third.header("x-ratelimit-remaining"), Some("0"));
    let retry: i64 = third
        .header("retry-after")
        .expect("retry-after")
        .parse()
        .expect("an integer");
    assert!((1..=3600).contains(&retry));
    let body = third.json();
    assert_eq!(body["code"], "TOO_MANY_REQUESTS");
    assert_eq!(body["instance"], "/v1/openapi.json");
    let other = send_request(
        app,
        request_from_ip("/v1/openapi.json", "203.0.113.2", None),
    )
    .await;
    assert_eq!(
        other.status,
        StatusCode::OK,
        "another address has its own bucket"
    );
}

#[tokio::test]
async fn an_untrusted_peer_is_counted_on_its_own_ip_whatever_ip_it_claims() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    let first = send_request(
        app.clone(),
        request_from_peer("198.51.100.7", "203.0.113.10", None),
    )
    .await;
    assert_eq!(first.status, StatusCode::OK);
    let second = send_request(app, request_from_peer("198.51.100.7", "203.0.113.11", None)).await;
    assert_eq!(
        second.status,
        StatusCode::TOO_MANY_REQUESTS,
        "a different claimed address must not buy a fresh bucket"
    );
}

#[tokio::test]
async fn the_full_api_key_and_the_sites_own_calls_bypass_the_limiter_and_carry_no_headers() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    for _ in 0..3 {
        for (label, request) in [
            (
                "full key with an address",
                request_from_ip("/v1/openapi.json", "203.0.113.3", Some("full")),
            ),
            (
                "internal key with no forwarded address",
                request_without_ip("/v1/openapi.json", "internal"),
            ),
            (
                "internal key from an untrusted peer",
                request_from_peer("127.0.0.1", "203.0.113.3", Some("internal")),
            ),
        ] {
            let sent = send_request(app.clone(), request).await;
            assert_eq!(sent.status, StatusCode::OK, "{label}");
            assert!(sent.header("x-ratelimit-limit").is_none(), "{label}");
        }
    }
}

#[tokio::test]
async fn a_visitor_the_website_forwards_is_counted_per_slash_64_at_the_visitor_request_limit() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    let limit = VISITOR_HOURLY_REQUEST_LIMIT.to_string();
    for (ip, remaining) in [
        ("2001:db8:7:7::1", VISITOR_HOURLY_REQUEST_LIMIT - 1),
        ("2001:db8:7:7::2", VISITOR_HOURLY_REQUEST_LIMIT - 2),
        ("2001:db8:7:8::1", VISITOR_HOURLY_REQUEST_LIMIT - 1),
    ] {
        let sent = send_request(
            app.clone(),
            request_from_ip("/v1/openapi.json", ip, Some("internal")),
        )
        .await;
        assert_eq!(sent.status, StatusCode::OK, "{ip}");
        assert_eq!(
            sent.header("x-ratelimit-limit"),
            Some(limit.as_str()),
            "{ip}"
        );
        assert_eq!(
            sent.header("x-ratelimit-remaining"),
            Some(remaining.to_string().as_str()),
            "{ip}"
        );
    }
}

#[tokio::test]
async fn a_visitor_forwarded_by_the_trusted_web_container_is_counted() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    let sent = send_request(
        app,
        request_from_peer("172.26.0.5", "2001:db8:9:9::1", Some("internal")),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.header("x-ratelimit-limit"),
        Some(VISITOR_HOURLY_REQUEST_LIMIT.to_string().as_str())
    );
    assert_eq!(
        sent.header("x-ratelimit-remaining"),
        Some((VISITOR_HOURLY_REQUEST_LIMIT - 1).to_string().as_str())
    );
}

#[tokio::test]
async fn a_forwarded_visitor_never_touches_the_api_key_cache_even_with_an_api_key_shaped_internal_key()
 {
    let search_index = FakeSearchIndex::empty();
    let internal = "qaf_abcdefghijklmnopqrstuvwxyz012345";
    let state = state_with(
        &search_index,
        StaticApiKeys::new(Some(internal.into()), Some("full".into())),
        1,
    );
    let app = crate::app(state.clone());
    let sent = send_request(
        app,
        request_from_ip("/v1/openapi.json", "2001:db8:9:9::1", Some(internal)),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.header("x-ratelimit-limit"),
        Some(VISITOR_HOURLY_REQUEST_LIMIT.to_string().as_str())
    );
    assert!(state.api_key_cache.is_empty());
}

#[tokio::test]
async fn website_visitors_and_anonymous_clients_are_counted_apart() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    let first = send_request(
        app.clone(),
        request_from_ip("/v1/openapi.json", "203.0.113.40", None),
    )
    .await;
    assert_eq!(first.status, StatusCode::OK);
    let second = send_request(
        app.clone(),
        request_from_ip("/v1/openapi.json", "203.0.113.40", None),
    )
    .await;
    assert_eq!(second.status, StatusCode::TOO_MANY_REQUESTS);
    let visitor = send_request(
        app,
        request_from_ip("/v1/openapi.json", "203.0.113.40", Some("internal")),
    )
    .await;
    assert_eq!(visitor.status, StatusCode::OK);
    assert_eq!(
        visitor.header("x-ratelimit-limit"),
        Some(VISITOR_HOURLY_REQUEST_LIMIT.to_string().as_str())
    );
}

#[tokio::test]
async fn an_api_key_client_the_accounts_database_cannot_resolve_falls_back_to_anonymous_pinned() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    let unknown = "qaf_00000000000000000000000000000000";
    let first = send_request(
        app.clone(),
        request_from_ip("/v1/openapi.json", "203.0.113.4", Some(unknown)),
    )
    .await;
    assert_eq!(first.status, StatusCode::OK);
    assert_eq!(first.header("x-ratelimit-limit"), Some("1"));
    let second = send_request(
        app,
        request_from_ip("/v1/openapi.json", "203.0.113.4", Some(unknown)),
    )
    .await;
    assert_eq!(second.status, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn a_malformed_api_key_is_anonymous_and_never_touches_the_api_key_cache() {
    let search_index = FakeSearchIndex::empty();
    let state = state_with(
        &search_index,
        StaticApiKeys::new(Some("internal".into()), Some("full".into())),
        5,
    );
    let app = crate::app(state.clone());
    for key in [
        "qaf_bad",
        "qaf_",
        "qaf_short",
        "qaf_a-bcdefghijklmnopqrstuvwxyz0123456789",
    ] {
        let sent = send_request(
            app.clone(),
            request_from_ip("/v1/openapi.json", "203.0.113.6", Some(key)),
        )
        .await;
        assert_eq!(sent.status, StatusCode::OK, "{key}");
        assert_eq!(sent.header("x-ratelimit-limit"), Some("5"), "{key}");
    }
    assert!(state.api_key_cache.is_empty());
}

#[tokio::test]
async fn a_non_utf8_api_key_header_is_treated_as_anonymous() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 5);
    let request = Request::builder()
        .uri("/v1/openapi.json")
        .header(
            "x-api-key",
            HeaderValue::from_bytes(&[0xff, 0xfe]).expect("opaque bytes"),
        )
        .body(Body::empty())
        .expect("a request");
    let sent = send_request(app, request).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.header("x-ratelimit-limit"), Some("5"));
}

#[tokio::test]
async fn clients_without_a_resolvable_ip_share_one_bucket() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    assert_eq!(
        send_request(app.clone(), request("GET", "/v1/openapi.json"))
            .await
            .status,
        StatusCode::OK
    );
    assert_eq!(
        send_request(app, request("GET", "/v1/openapi.json"))
            .await
            .status,
        StatusCode::TOO_MANY_REQUESTS
    );
}

#[tokio::test]
async fn the_health_probe_and_the_account_api_sit_outside_the_limiter() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    for _ in 0..3 {
        assert_eq!(
            send_request(app.clone(), request("GET", "/healthz"))
                .await
                .status,
            StatusCode::OK
        );
    }
    let sent = send_request(app, request("GET", "/account/nope")).await;
    assert_ne!(sent.status, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn a_refused_request_does_not_touch_the_backend() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    let _result = send_request(
        app.clone(),
        request_from_ip("/v1/search?query=x", "203.0.113.5", None),
    )
    .await;
    let refused = send_request(
        app,
        request_from_ip("/v1/search?query=x", "203.0.113.5", None),
    )
    .await;
    assert_eq!(refused.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(
        search_index.asked().len(),
        2,
        "the first request asked both sections, the refused one asked nothing"
    );
}

#[tokio::test]
async fn a_refused_request_still_reports_the_request_limit_it_spent() {
    let search_index = FakeSearchIndex::empty();
    for path in [
        "/v1/poems?cursor=0",
        "/v1/meters/ALTAWIL",
        "/v1/search?sections=bogus",
    ] {
        let sent = send_request(
            app(&search_index, 5),
            request_from_ip(path, "203.0.113.9", None),
        )
        .await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
        assert_eq!(sent.header("x-ratelimit-limit"), Some("5"), "{path}");
        assert!(sent.header("x-ratelimit-remaining").is_some(), "{path}");
        assert!(sent.header("x-ratelimit-reset").is_some(), "{path}");
    }
    let last = send_request(
        app(&search_index, 5),
        request_from_ip("/v1/poems?cursor=0", "203.0.113.10", None),
    )
    .await;
    assert_eq!(last.header("x-ratelimit-remaining"), Some("4"));
}

const WIDE_MCP_REQUEST_LIMITS: McpRequestLimits = McpRequestLimits {
    hourly_request_limit: 1_000_000,
    per_second_request_limit: 1_000_000,
    hourly_ip_request_limit: 500,
};

fn mcp_app(
    search_index: &Arc<FakeSearchIndex>,
    api_key: &str,
    mcp: McpRequestLimits,
) -> (AppState, axum::Router) {
    let mut state = state_with(
        search_index,
        StaticApiKeys::new(Some("internal".into()), Some("full".into()))
            .with_mcp_key(Some(api_key.into())),
        1,
    );
    state.mcp_request_limits = mcp;
    (state.clone(), crate::app(state))
}

#[tokio::test]
async fn mcp_clients_are_counted_per_ip_apart_from_visitors_and_anonymous_clients() {
    let search_index = FakeSearchIndex::empty();
    let (_, app) = mcp_app(&search_index, "mcp", WIDE_MCP_REQUEST_LIMITS);
    let limit = WIDE_MCP_REQUEST_LIMITS.hourly_ip_request_limit.to_string();
    for (ip, remaining) in [
        (
            "203.0.113.5",
            WIDE_MCP_REQUEST_LIMITS.hourly_ip_request_limit - 1,
        ),
        (
            "203.0.113.5",
            WIDE_MCP_REQUEST_LIMITS.hourly_ip_request_limit - 2,
        ),
        (
            "203.0.113.6",
            WIDE_MCP_REQUEST_LIMITS.hourly_ip_request_limit - 1,
        ),
    ] {
        let sent = send_request(
            app.clone(),
            request_from_ip("/v1/openapi.json", ip, Some("mcp")),
        )
        .await;
        assert_eq!(sent.status, StatusCode::OK, "{ip}");
        assert_eq!(
            sent.header("x-ratelimit-limit"),
            Some(limit.as_str()),
            "{ip}"
        );
        assert_eq!(
            sent.header("x-ratelimit-remaining"),
            Some(remaining.to_string().as_str()),
            "{ip}"
        );
    }
    let anonymous = send_request(
        app,
        request_from_ip("/v1/openapi.json", "203.0.113.5", None),
    )
    .await;
    assert_eq!(anonymous.status, StatusCode::OK);
    assert_eq!(anonymous.header("x-ratelimit-limit"), Some("1"));
}

#[tokio::test]
async fn an_mcp_call_with_no_ip_is_limited_never_unlimited() {
    let search_index = FakeSearchIndex::empty();
    let (_, app) = mcp_app(&search_index, "mcp", WIDE_MCP_REQUEST_LIMITS);
    let sent = send_request(app, request_without_ip("/v1/openapi.json", "mcp")).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.header("x-ratelimit-limit"),
        Some(
            WIDE_MCP_REQUEST_LIMITS
                .hourly_ip_request_limit
                .to_string()
                .as_str()
        )
    );
}

#[tokio::test]
async fn an_untrusted_peer_cannot_choose_the_mcp_ip() {
    let search_index = FakeSearchIndex::empty();
    let (_, app) = mcp_app(&search_index, "mcp", WIDE_MCP_REQUEST_LIMITS);
    for (claimed, remaining) in [
        (
            "203.0.113.10",
            WIDE_MCP_REQUEST_LIMITS.hourly_ip_request_limit - 1,
        ),
        (
            "203.0.113.11",
            WIDE_MCP_REQUEST_LIMITS.hourly_ip_request_limit - 2,
        ),
    ] {
        let sent = send_request(
            app.clone(),
            request_from_peer("198.51.100.7", claimed, Some("mcp")),
        )
        .await;
        assert_eq!(sent.status, StatusCode::OK, "{claimed}");
        assert_eq!(
            sent.header("x-ratelimit-remaining"),
            Some(remaining.to_string().as_str()),
            "a claimed address must not buy a fresh bucket"
        );
    }
}

#[tokio::test]
async fn the_mcp_hourly_total_refuses_over_http() {
    let search_index = FakeSearchIndex::empty();
    let (_, app) = mcp_app(
        &search_index,
        "mcp",
        McpRequestLimits {
            hourly_request_limit: 2,
            per_second_request_limit: 1_000_000,
            hourly_ip_request_limit: 1_000_000,
        },
    );
    for (ip, status) in [
        ("203.0.113.21", StatusCode::OK),
        ("203.0.113.22", StatusCode::OK),
        ("203.0.113.23", StatusCode::TOO_MANY_REQUESTS),
    ] {
        let sent = send_request(
            app.clone(),
            request_from_ip("/v1/openapi.json", ip, Some("mcp")),
        )
        .await;
        assert_eq!(sent.status, status, "{ip}");
    }
}

#[tokio::test]
async fn an_mcp_call_never_touches_the_api_key_cache() {
    let search_index = FakeSearchIndex::empty();
    let key = "qaf_abcdefghijklmnopqrstuvwxyz012345";
    let (state, app) = mcp_app(&search_index, key, WIDE_MCP_REQUEST_LIMITS);
    let sent = send_request(
        app,
        request_from_ip("/v1/openapi.json", "2001:db8:9:9::1", Some(key)),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.header("x-ratelimit-limit"),
        Some(
            WIDE_MCP_REQUEST_LIMITS
                .hourly_ip_request_limit
                .to_string()
                .as_str()
        )
    );
    assert!(state.api_key_cache.is_empty());
}

#[tokio::test]
async fn without_trusted_proxies_the_web_container_cannot_forward_a_visitor() {
    let search_index = FakeSearchIndex::empty();
    let app = crate::app(state_with(
        &search_index,
        StaticApiKeys::new(Some("internal".into()), Some("full".into())),
        1,
    ));
    let sent = send_request(
        app,
        request_from_peer("172.26.0.5", "2001:db8:9:9::1", Some("internal")),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.header("x-ratelimit-limit"), None);
}

#[tokio::test]
async fn an_unknown_v1_route_is_counted() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 2);
    let first = send_request(
        app.clone(),
        request_from_ip("/v1/nope", "203.0.113.9", None),
    )
    .await;
    assert_eq!(first.status, StatusCode::NOT_FOUND);
    assert_eq!(first.header("x-ratelimit-remaining"), Some("1"));
    let slash = send_request(app.clone(), request_from_ip("/v1/", "203.0.113.9", None)).await;
    assert_eq!(slash.status, StatusCode::NOT_FOUND);
    assert_eq!(slash.header("x-ratelimit-remaining"), Some("0"));
    let root = send_request(app, request_from_ip("/nope", "203.0.113.9", None)).await;
    assert_eq!(root.status, StatusCode::NOT_FOUND);
    assert_eq!(root.header("x-ratelimit-remaining"), None);
}

#[tokio::test]
async fn the_scalar_script_is_not_counted() {
    let search_index = FakeSearchIndex::empty();
    let app = app(&search_index, 1);
    for _ in 0..3 {
        let sent = send_request(
            app.clone(),
            request_from_ip(
                "/v1/docs/scalar-api-reference-1.68.0.js",
                "203.0.113.10",
                None,
            ),
        )
        .await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.header("x-ratelimit-remaining"), None);
    }
}
