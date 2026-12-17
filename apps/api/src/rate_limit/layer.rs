use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::{ConnectInfo, OriginalUri, Request, State};
use axum::http::{HeaderMap, HeaderValue, header};
use axum::middleware::Next;
use axum::response::Response;

use crate::features::accounts::api_keys::service::{API_KEY_HEADER, is_well_formed_api_key};
use crate::http::client_ip;
use crate::http::error::AppError;
use crate::rate_limit::buckets::{
    SECONDS_PER_HOUR, api_key_lookup_request_limits, mcp_request_limit_name,
    mcp_request_limits_for, request_limits_for_client, visitor_request_limits,
};
use crate::rate_limit::limiter::{Decision, Limiter};
use crate::state::AppState;

pub const RATE_LIMIT_SWEEP_INTERVAL_SECONDS: u64 = 300;
pub const RATE_LIMIT_LIMIT_HEADER: &str = "x-ratelimit-limit";
pub const RATE_LIMIT_REMAINING_HEADER: &str = "x-ratelimit-remaining";
pub const RATE_LIMIT_RESET_HEADER: &str = "x-ratelimit-reset";

fn hour_index_of(now: i64) -> i64 {
    now.div_euclid(SECONDS_PER_HOUR)
}

fn now_seconds() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| i64::try_from(elapsed.as_secs()).unwrap_or(0))
}

fn set_header_number(headers: &mut HeaderMap, name: impl header::IntoHeaderName, value: i64) {
    if let Ok(value) = HeaderValue::from_str(&value.to_string()) {
        headers.insert(name, value);
    }
}

fn set_request_limit_headers(headers: &mut HeaderMap, decision: &Decision) {
    set_header_number(headers, RATE_LIMIT_LIMIT_HEADER, i64::from(decision.limit));
    set_header_number(
        headers,
        RATE_LIMIT_REMAINING_HEADER,
        i64::from(decision.remaining_count),
    );
    set_header_number(headers, RATE_LIMIT_RESET_HEADER, decision.reset_at);
}

fn retry_after_seconds(decision: &Decision, now: i64) -> i64 {
    decision.reset_at.saturating_sub(now).max(1)
}

pub async fn limit_requests(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let presented_key = request
        .headers()
        .get(API_KEY_HEADER)
        .and_then(|value| value.to_str().ok());
    let peer_ip = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|ConnectInfo(peer)| peer.ip());
    let visitor_ip = if state.static_api_keys.is_internal(presented_key) {
        client_ip::forwarded_client_ip(request.headers(), peer_ip, &state.trusted_proxies)
    } else {
        None
    };
    if state.static_api_keys.is_unlimited(presented_key) && visitor_ip.is_none() {
        tracing::Span::current().record("has_api_key", true);
        return next.run(request).await;
    }

    let now = now_seconds();
    let is_mcp = state.static_api_keys.is_mcp(presented_key);
    let client = match presented_key {
        Some(presented_key)
            if !is_mcp && visitor_ip.is_none() && is_well_formed_api_key(presented_key) =>
        {
            let cached = state.api_key_cache.get(presented_key, now);
            let client_ip = client_ip::resolve_client_ip_from_peer(
                request.headers(),
                peer_ip,
                &state.trusted_proxies,
            );
            if cached.is_some()
                || state
                    .limiter
                    .check_limits(&api_key_lookup_request_limits(client_ip), now)
                    .is_allowed
            {
                state
                    .api_key_cache
                    .find_or_load_client(state.api_keys.as_ref(), presented_key, now)
                    .await
                    .unwrap_or(None)
            } else {
                None
            }
        }
        _ => None,
    };
    let now = now_seconds();

    let request_limits = if is_mcp {
        mcp_request_limits_for(
            client_ip::forwarded_client_ip(request.headers(), peer_ip, &state.trusted_proxies),
            state.mcp_request_limits,
        )
    } else {
        match visitor_ip {
            Some(visitor_ip) => visitor_request_limits(visitor_ip),
            None => request_limits_for_client(
                client,
                client_ip::resolve_client_ip_from_peer(
                    request.headers(),
                    peer_ip,
                    &state.trusted_proxies,
                ),
                state.anonymous_hourly_request_limit,
            ),
        }
    };
    let check = state.limiter.check_limits(&request_limits, now);
    if is_mcp {
        match check.refused_bucket {
            None => state.metrics.record_mcp_request_admitted(),
            Some(bucket) => state
                .metrics
                .record_mcp_request_refused(mcp_request_limit_name(bucket)),
        }
    }

    if let Some(client) = client
        && check.is_allowed
    {
        state
            .usage
            .record_request(client.api_key_id, hour_index_of(now));
    }

    let span = tracing::Span::current();
    span.record(
        "rate_limit_remaining",
        i64::from(check.reported.remaining_count),
    );
    span.record("has_api_key", client.is_some() || visitor_ip.is_some());
    if let Some(client) = client {
        span.record("api_key_id", client.api_key_id);
    }

    if !check.is_allowed {
        let path = request.extensions().get::<OriginalUri>().map_or_else(
            || request.uri().path().to_string(),
            |uri| uri.path().to_string(),
        );
        let refused = check.refused.unwrap_or(check.sustained);
        let mut response = AppError::TooManyRequests.render_at(&path);
        set_request_limit_headers(response.headers_mut(), &check.reported);
        set_header_number(
            response.headers_mut(),
            header::RETRY_AFTER,
            retry_after_seconds(&refused, now),
        );
        return response;
    }

    let mut response = next.run(request).await;
    set_request_limit_headers(response.headers_mut(), &check.reported);
    response
}

pub fn spawn_window_sweeper(limiter: Arc<Limiter>) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(std::time::Duration::from_secs(
            RATE_LIMIT_SWEEP_INTERVAL_SECONDS,
        ));
        loop {
            ticker.tick().await;
            limiter.remove_expired_windows(now_seconds());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usage_is_counted_by_the_whole_hours_since_the_epoch() {
        assert_eq!(hour_index_of(0), 0);
        assert_eq!(hour_index_of(SECONDS_PER_HOUR - 1), 0);
        assert_eq!(hour_index_of(SECONDS_PER_HOUR), 1);
        assert_eq!(hour_index_of(SECONDS_PER_HOUR * 500_000 + 7), 500_000);
    }

    #[test]
    fn retry_after_is_at_least_one_second() {
        let decision = Decision {
            is_allowed: false,
            limit: 1,
            remaining_count: 0,
            reset_at: 100,
        };
        assert_eq!(retry_after_seconds(&decision, 100), 1);
        assert_eq!(retry_after_seconds(&decision, 150), 1);
        assert_eq!(retry_after_seconds(&decision, 40), 60);
    }
}
