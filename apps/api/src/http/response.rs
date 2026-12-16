use axum::body::Body;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::Response;
use serde::Serialize;
use utoipa::ToSchema;

use crate::http::pagination::{self, Key, Slice};

#[derive(Serialize, ToSchema)]
#[schema(
    description = "One page of a longer list under `data`. Pass `next` or `prev` as the `cursor` parameter to get the next or previous page."
)]
pub struct PageEnvelope<T> {
    /// The items of this page.
    pub data: Vec<T>,
    /// Number of items in the whole list. In a search section it stops at 10,000.
    #[schema(example = 104)]
    pub total: u32,
    /// The cursor of the next page, or null on the last page.
    #[schema(required = true, example = "eyJhZnRlciI6MTI2NH0")]
    pub next: Option<String>,
    /// The cursor of the previous page, or null on the first page.
    #[schema(required = true, example = "eyJiZWZvcmUiOjEyMzV9")]
    pub prev: Option<String>,
}

impl<T> PageEnvelope<T> {
    pub fn new<U, K: Key>(page: Slice<U, K>, total: u32, item: impl FnMut(U) -> T) -> Self {
        Self {
            data: page.items.into_iter().map(item).collect(),
            total,
            next: page.next.map(pagination::encode),
            prev: page.prev.map(pagination::encode),
        }
    }
}

#[derive(Serialize, ToSchema)]
#[schema(description = "Every item of a short list under `data`.")]
pub struct ListEnvelope<T> {
    /// The items.
    pub data: Vec<T>,
}

#[derive(Serialize, ToSchema)]
#[schema(description = "The requested item under `data`.")]
pub struct ItemEnvelope<T> {
    /// The requested item.
    pub data: T,
}

const REDIRECT_STATUS: StatusCode = StatusCode::FOUND;

pub(crate) fn redirect(location: &str, cache_control: Option<&'static str>) -> Response {
    redirect_with(REDIRECT_STATUS, location, cache_control)
}

pub(crate) fn permanent_redirect(location: &str, cache_control: &'static str) -> Response {
    redirect_with(StatusCode::MOVED_PERMANENTLY, location, Some(cache_control))
}

#[expect(
    clippy::expect_used,
    reason = "a redirect with no body is always valid"
)]
fn redirect_with(
    status: StatusCode,
    location: &str,
    cache_control: Option<&'static str>,
) -> Response {
    let mut response = Response::builder()
        .status(status)
        .body(Body::empty())
        .expect("a redirect with no body is always valid");
    if let Ok(value) = HeaderValue::from_str(location) {
        response.headers_mut().insert(header::LOCATION, value);
    }
    if let Some(cache_control) = cache_control {
        response.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static(cache_control),
        );
    }
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_permanent_redirect_is_a_301_carrying_its_location_and_cache_policy() {
        let response = permanent_redirect("/v1/poems/TnKK", "private, max-age=300");
        assert_eq!(response.status(), StatusCode::MOVED_PERMANENTLY);
        assert_eq!(response.headers()[header::LOCATION], "/v1/poems/TnKK");
        assert_eq!(
            response.headers()[header::CACHE_CONTROL],
            "private, max-age=300"
        );
    }
}
