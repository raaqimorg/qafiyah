use axum::body::Body;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde::Serialize;
use utoipa::ToSchema;

use crate::http::pagination::{self, CursorKey, ListScope, Page};

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
#[schema(
    description = "One page of a longer list under `data`. Pass `nextCursor` or `previousCursor` as the `cursor` parameter to get the next or previous page."
)]
pub struct PageResponse<T> {
    /// The items of this page.
    pub data: Vec<T>,
    /// Number of items in the whole list. In a search section it stops at 10,000.
    #[schema(example = 104)]
    pub total_count: u32,
    /// The number of this page, from 1. Null when the cursor carries no valid signature of this API.
    #[schema(required = true, example = 2)]
    pub page_number: Option<u32>,
    /// The cursor of this page, as the `nextCursor` of the page before gave it, or null on the first page. A page that `previousCursor` opened holds the same items under another cursor, so link to this one.
    #[schema(required = true)]
    pub cursor: Option<String>,
    /// The cursor of the next page, or null on the last page.
    #[schema(required = true)]
    pub next_cursor: Option<String>,
    /// The cursor of the previous page, or null on the first page.
    #[schema(required = true)]
    pub previous_cursor: Option<String>,
}

impl<T> PageResponse<T> {
    pub fn new<U, K: CursorKey>(
        page: Page<U, K>,
        page_number: Option<u32>,
        scope: &ListScope,
        total_count: u32,
        item: impl FnMut(U) -> T,
    ) -> Self {
        let next_number = page_number.map(|number| number.saturating_add(1));
        let previous_number = page_number.map(|number| number.saturating_sub(1).max(1));
        Self {
            data: page.items.into_iter().map(item).collect(),
            total_count,
            page_number,
            cursor: page
                .cursor
                .map(|cursor| pagination::encode_page_cursor(cursor, page_number, scope)),
            next_cursor: page
                .next_cursor
                .map(|cursor| pagination::encode_page_cursor(cursor, next_number, scope)),
            previous_cursor: page
                .previous_cursor
                .map(|cursor| pagination::encode_page_cursor(cursor, previous_number, scope)),
        }
    }
}

#[derive(Serialize, ToSchema)]
#[schema(description = "Every item of a short list under `data`.")]
pub struct ListResponse<T> {
    /// The items.
    pub data: Vec<T>,
}

#[derive(Serialize, ToSchema)]
#[schema(description = "The requested item under `data`.")]
pub struct ItemResponse<T> {
    /// The requested item.
    pub data: T,
}

pub fn with_content_language<T: IntoResponse>(locale: &str, body: T) -> Response {
    let mut response = body.into_response();
    if let Ok(value) = HeaderValue::from_str(locale) {
        response
            .headers_mut()
            .insert(header::CONTENT_LANGUAGE, value);
    }
    response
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
    fn sets_content_language() {
        let response = with_content_language("en", "body");
        assert_eq!(
            response
                .headers()
                .get(header::CONTENT_LANGUAGE)
                .map(HeaderValue::as_bytes),
            Some(b"en".as_slice())
        );
    }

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
