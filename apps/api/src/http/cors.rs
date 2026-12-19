use std::sync::LazyLock;

use axum::body::Body;
use axum::extract::Request;
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::middleware::Next;
use axum::response::Response;

use crate::features::accounts::api_keys::service::API_KEY_HEADER;
use crate::rate_limit::layer::{
    RATE_LIMIT_LIMIT_HEADER, RATE_LIMIT_REMAINING_HEADER, RATE_LIMIT_RESET_HEADER,
};

const ALLOW_ORIGIN: &str = "*";

const EXPOSE_HEADERS: [&str; 6] = [
    "Content-Type",
    "ETag",
    RATE_LIMIT_LIMIT_HEADER,
    RATE_LIMIT_REMAINING_HEADER,
    RATE_LIMIT_RESET_HEADER,
    "retry-after",
];

static EXPOSE_HEADERS_VALUE: LazyLock<HeaderValue> = LazyLock::new(|| {
    HeaderValue::from_str(&EXPOSE_HEADERS.join(","))
        .unwrap_or_else(|_| HeaderValue::from_static(""))
});

const ALLOW_METHODS: &str = "GET,HEAD,OPTIONS";

const ALLOW_HEADERS: [&str; 2] = [API_KEY_HEADER, "if-none-match"];

static ALLOW_HEADERS_VALUE: LazyLock<HeaderValue> = LazyLock::new(|| {
    HeaderValue::from_str(&ALLOW_HEADERS.join(",")).unwrap_or_else(|_| HeaderValue::from_static(""))
});

const PREFLIGHT_MAX_AGE_SECONDS: &str = "600";

const VARY: &str = "Access-Control-Request-Headers";

fn set_header(response: &mut Response, name: header::HeaderName, value: HeaderValue) {
    response.headers_mut().insert(name, value);
}

fn preflight() -> Response {
    let mut response = Response::new(Body::empty());
    *response.status_mut() = StatusCode::NO_CONTENT;
    set_header(
        &mut response,
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        HeaderValue::from_static(ALLOW_ORIGIN),
    );
    set_header(
        &mut response,
        header::ACCESS_CONTROL_EXPOSE_HEADERS,
        EXPOSE_HEADERS_VALUE.clone(),
    );
    set_header(
        &mut response,
        header::ACCESS_CONTROL_MAX_AGE,
        HeaderValue::from_static(PREFLIGHT_MAX_AGE_SECONDS),
    );
    set_header(
        &mut response,
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static(ALLOW_METHODS),
    );
    set_header(
        &mut response,
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        ALLOW_HEADERS_VALUE.clone(),
    );
    set_header(&mut response, header::VARY, HeaderValue::from_static(VARY));
    response
}

pub async fn add_cors_headers(request: Request, next: Next) -> Response {
    if request.method() == Method::OPTIONS {
        return preflight();
    }
    let mut response = next.run(request).await;
    set_header(
        &mut response,
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        HeaderValue::from_static(ALLOW_ORIGIN),
    );
    set_header(
        &mut response,
        header::ACCESS_CONTROL_EXPOSE_HEADERS,
        EXPOSE_HEADERS_VALUE.clone(),
    );
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preflight_advertises_the_api_key_and_revalidation_headers() {
        let response = preflight();
        assert_eq!(response.status(), StatusCode::NO_CONTENT);
        assert_eq!(
            response.headers().get(header::ACCESS_CONTROL_ALLOW_HEADERS),
            Some(&HeaderValue::from_static("x-api-key,if-none-match"))
        );
    }
}
