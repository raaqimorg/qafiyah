use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::{ConnectInfo, OriginalUri, Request, State};
use axum::http::{HeaderMap, HeaderValue, header};
use axum::middleware::Next;
use axum::response::Response;

use crate::accounts::api_keys::service::API_KEY_HEADER;
use crate::http::client_ip;
use crate::http::error::AppError;
use crate::rate_limit::buckets::{
    key_lookup_limits, limits_for, mcp_limit_label, mcp_limits, visitor_limits,
};
use crate::rate_limit::limiter::{Decision, Limiter};
use crate::state::AppState;

pub const SECONDS_PER_HOUR: i64 = 3600;
pub const RATE_LIMIT_SWEEP_SECONDS: u64 = 300;
pub const RATE_LIMIT_LIMIT_HEADER: &str = "x-ratelimit-limit";
pub const RATE_LIMIT_REMAINING_HEADER: &str = "x-ratelimit-remaining";
pub const RATE_LIMIT_RESET_HEADER: &str = "x-ratelimit-reset";

fn hour_of(now: i64) -> i64 {
    now.div_euclid(SECONDS_PER_HOUR)
}

fn now_seconds() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| i64::try_from(elapsed.as_secs()).unwrap_or(0))
}

fn set(headers: &mut HeaderMap, name: impl header::IntoHeaderName, value: i64) {
    if let Ok(value) = HeaderValue::from_str(&value.to_string()) {
        headers.insert(name, value);
    }
}

fn annotate(headers: &mut HeaderMap, decision: &Decision) {
    set(headers, RATE_LIMIT_LIMIT_HEADER, i64::from(decision.limit));
    set(
        headers,
        RATE_LIMIT_REMAINING_HEADER,
        i64::from(decision.remaining),
    );
    set(headers, RATE_LIMIT_RESET_HEADER, decision.reset);
}

fn retry_after(decision: &Decision, now: i64) -> i64 {
    decision.reset.saturating_sub(now).max(1)
}

pub async fn layer(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let key = request
        .headers()
        .get(API_KEY_HEADER)
        .and_then(|value| value.to_str().ok());
    let peer = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|ConnectInfo(peer)| peer.ip());
    let visitor = if state.keys.is_internal(key) {
        client_ip::forwarded_client_ip(request.headers(), peer, &state.trusted_proxies)
    } else {
        None
    };
    if state.keys.is_unlimited(key) && visitor.is_none() {
        tracing::Span::current().record("keyed", true);
        return next.run(request).await;
    }

    let now = now_seconds();
    let mcp = state.keys.is_mcp(key);
    let caller = match key {
        Some(key)
            if !mcp
                && visitor.is_none()
                && crate::accounts::api_keys::service::is_well_formed(key) =>
        {
            let cached = state.key_cache.get(key, now);
            let address = client_ip::resolve_client_ip_from_peer(
                request.headers(),
                peer,
                &state.trusted_proxies,
            );
            if cached.is_some()
                || state
                    .limiter
                    .check_all(&key_lookup_limits(address), now)
                    .allowed
            {
                state
                    .key_cache
                    .resolve(state.api_keys.as_ref(), key, now)
                    .await
                    .unwrap_or(None)
            } else {
                None
            }
        }
        _ => None,
    };
    let now = now_seconds();

    let limits = if mcp {
        mcp_limits(
            client_ip::forwarded_client_ip(request.headers(), peer, &state.trusted_proxies),
            state.mcp,
        )
    } else {
        match visitor {
            Some(visitor) => visitor_limits(visitor),
            None => limits_for(
                caller,
                client_ip::resolve_client_ip_from_peer(
                    request.headers(),
                    peer,
                    &state.trusted_proxies,
                ),
                state.anon_requests,
            ),
        }
    };
    let outcome = state.limiter.check_all(&limits, now);
    if mcp {
        match outcome.refused_by {
            None => state.metrics.record_mcp_admitted(),
            Some(bucket) => state.metrics.record_mcp_refusal(mcp_limit_label(bucket)),
        }
    }

    if let Some(caller) = caller
        && outcome.allowed
    {
        state.usage.record(caller.key_id, hour_of(now));
    }

    let span = tracing::Span::current();
    span.record(
        "rate_limit_remaining",
        i64::from(outcome.reported.remaining),
    );
    span.record("keyed", caller.is_some() || visitor.is_some());
    if let Some(caller) = caller {
        span.record("api_key_id", caller.key_id);
    }

    if !outcome.allowed {
        let path = request.extensions().get::<OriginalUri>().map_or_else(
            || request.uri().path().to_string(),
            |uri| uri.path().to_string(),
        );
        let refused = outcome.refused.unwrap_or(outcome.sustained);
        let mut response = AppError::TooManyRequests.render_at(&path);
        annotate(response.headers_mut(), &outcome.reported);
        set(
            response.headers_mut(),
            header::RETRY_AFTER,
            retry_after(&refused, now),
        );
        return response;
    }

    let mut response = next.run(request).await;
    annotate(response.headers_mut(), &outcome.reported);
    response
}

pub fn sweeper(limiter: Arc<Limiter>) {
    tokio::spawn(async move {
        let mut ticker =
            tokio::time::interval(std::time::Duration::from_secs(RATE_LIMIT_SWEEP_SECONDS));
        loop {
            ticker.tick().await;
            limiter.sweep(now_seconds());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usage_is_counted_by_the_whole_hours_since_the_epoch() {
        assert_eq!(hour_of(0), 0);
        assert_eq!(hour_of(SECONDS_PER_HOUR - 1), 0);
        assert_eq!(hour_of(SECONDS_PER_HOUR), 1);
        assert_eq!(hour_of(SECONDS_PER_HOUR * 500_000 + 7), 500_000);
    }

    #[test]
    fn retry_after_is_at_least_one_second() {
        let decision = Decision {
            allowed: false,
            limit: 1,
            remaining: 0,
            reset: 100,
        };
        assert_eq!(retry_after(&decision, 100), 1);
        assert_eq!(retry_after(&decision, 150), 1);
        assert_eq!(retry_after(&decision, 40), 60);
    }
}
