use std::sync::Arc;

use axum::extract::Request;
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use serde::Serialize;
use utoipa::ToSchema;

use crate::database::StoreError;
use crate::features::poems::types::PoemError;
use crate::features::site::handlers::PRODUCTION_SITE_URL;
use crate::features::taxonomies::types::Taxonomy;
use crate::http::cache::NO_STORE_CACHE_CONTROL;
use crate::observability::sentry;
use crate::rate_limit::layer::{
    RATE_LIMIT_LIMIT_HEADER, RATE_LIMIT_REMAINING_HEADER, RATE_LIMIT_RESET_HEADER,
};

pub const UNAVAILABLE_RETRY_AFTER_SECONDS: u64 = 2;

const PROBLEM_DETAILS_CONTENT_TYPE: &str = "application/problem+json";

#[derive(Clone, Copy, Debug)]
pub enum Resource {
    Term(Taxonomy),
    Feeling,
    WordEnding,
    Poem,
    Poet,
    ApiKey,
    User,
}

impl Resource {
    fn not_found_detail(self) -> &'static str {
        match self {
            Resource::Term(Taxonomy::Meter) => "Meter not found",
            Resource::Term(Taxonomy::Rhyme) => "Rhyme not found",
            Resource::Term(Taxonomy::Theme) => "Theme not found",
            Resource::Term(Taxonomy::Era) => "Era not found",
            Resource::Term(Taxonomy::Collection) => "Collection not found",
            Resource::Term(Taxonomy::PoemType) => "Poem type not found",
            Resource::Feeling => "Feeling not found",
            Resource::WordEnding => "Word ending not found",
            Resource::Poem => "Poem not found",
            Resource::Poet => "Poet not found",
            Resource::ApiKey => "API key not found",
            Resource::User => "User not found",
        }
    }
}

#[derive(Clone, Debug, Serialize, ToSchema)]
pub struct ProblemDetails {
    /// A URI identifying the kind of error. It is an identifier and does not resolve to a page.
    #[serde(rename = "type")]
    #[schema(format = "uri", example = "https://qafiyah.com/errors/not-found")]
    pub type_url: String,
    /// A short summary of the kind of error.
    #[schema(example = "Resource not found")]
    pub title: String,
    /// The HTTP status code.
    #[schema(value_type = i32, example = 404)]
    pub status: u16,
    /// A stable machine-readable code, such as `NOT_FOUND`, `BAD_REQUEST`, `TOO_MANY_REQUESTS`, or `SERVICE_UNAVAILABLE`.
    #[schema(example = "NOT_FOUND")]
    pub code: String,
    /// The path of the request that failed.
    #[schema(example = "/v1/meters/zzzz")]
    pub instance: String,
    /// What went wrong with this request, in English.
    #[schema(example = "Meter not found")]
    pub detail: String,
}

impl ProblemDetails {
    fn new(status: StatusCode, code: &str, title: &str, detail: &str) -> Self {
        Self {
            type_url: type_url(code),
            title: title.to_string(),
            status: status.as_u16(),
            code: code.to_string(),
            instance: String::new(),
            detail: detail.to_string(),
        }
    }

    pub fn no_route(method: &Method, path: &str) -> Self {
        Self::new(
            StatusCode::NOT_FOUND,
            "NOT_FOUND",
            "Resource not found",
            &format!("No route matches {method} {path}"),
        )
    }

    pub fn method_not_allowed(method: &Method, path: &str) -> Self {
        Self::new(
            StatusCode::METHOD_NOT_ALLOWED,
            "METHOD_NOT_ALLOWED",
            "Method not allowed",
            &format!("Method {method} is not allowed for {path}"),
        )
    }

    pub fn bad_request(detail: &str) -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "BAD_REQUEST",
            "Bad request",
            detail,
        )
    }

    pub fn internal(detail: &str) -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "INTERNAL_SERVER_ERROR",
            "Internal server error",
            detail,
        )
    }

    fn status_code(&self) -> StatusCode {
        StatusCode::from_u16(self.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR)
    }
}

#[derive(thiserror::Error, Debug)]
pub enum AppError {
    #[error("{0:?} not found")]
    NotFound(Resource),
    #[error("unauthorized")]
    Unauthorized,
    #[error("too many active API keys")]
    TooManyApiKeys,
    #[error("email already belongs to another user")]
    EmailTaken,
    #[error("poem data is invalid")]
    InvalidPoemData,
    #[error("no random poem is available")]
    RandomPoemUnavailable,
    #[error("database error")]
    Database(String),
    #[error("search error: {0}")]
    Search(String),
    #[error("unavailable: {0}")]
    Unavailable(String),
    #[error("too many requests")]
    TooManyRequests,
    #[error("{0:?}")]
    ProblemDetails(Box<ProblemDetails>),
}

impl AppError {
    fn problem_details(&self) -> ProblemDetails {
        match self {
            AppError::NotFound(resource) => ProblemDetails::new(
                StatusCode::NOT_FOUND,
                "NOT_FOUND",
                "Resource not found",
                resource.not_found_detail(),
            ),
            AppError::Unauthorized => ProblemDetails::new(
                StatusCode::UNAUTHORIZED,
                "UNAUTHORIZED",
                "Unauthorized",
                "Unauthorized",
            ),
            AppError::TooManyApiKeys => ProblemDetails::new(
                StatusCode::CONFLICT,
                "TOO_MANY_API_KEYS",
                "Too many active API keys",
                "Revoke an existing API key before creating another",
            ),
            AppError::EmailTaken => ProblemDetails::new(
                StatusCode::CONFLICT,
                "EMAIL_TAKEN",
                "Email already belongs to another user",
                "This email is already used by a different user",
            ),
            AppError::InvalidPoemData => ProblemDetails::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "INVALID_POEM_DATA",
                "Poem data is invalid",
                "Unable to load poem",
            ),
            AppError::RandomPoemUnavailable => {
                ProblemDetails::internal("Failed to fetch random poem")
            }
            AppError::Search(_) | AppError::Database(_) => {
                ProblemDetails::internal("Internal server error")
            }
            AppError::Unavailable(_) => ProblemDetails::new(
                StatusCode::SERVICE_UNAVAILABLE,
                "SERVICE_UNAVAILABLE",
                "Service unavailable",
                "Temporarily unavailable, try again shortly",
            ),
            AppError::TooManyRequests => ProblemDetails::new(
                StatusCode::TOO_MANY_REQUESTS,
                "TOO_MANY_REQUESTS",
                "Too many requests",
                "Too many requests",
            ),
            AppError::ProblemDetails(problem_details) => (**problem_details).clone(),
        }
    }

    pub fn render_at(&self, instance: &str) -> Response {
        render(ProblemDetails {
            instance: instance.to_string(),
            ..self.problem_details()
        })
    }
}

impl From<ProblemDetails> for AppError {
    fn from(problem_details: ProblemDetails) -> Self {
        AppError::ProblemDetails(Box::new(problem_details))
    }
}

impl From<StoreError> for AppError {
    fn from(error: StoreError) -> Self {
        match error {
            StoreError::Database(cause) => AppError::Database(cause),
            StoreError::Search(cause) => AppError::Search(cause),
            StoreError::Unavailable(cause) => AppError::Unavailable(cause),
        }
    }
}

impl From<PoemError> for AppError {
    fn from(error: PoemError) -> Self {
        match error {
            PoemError::PoetHidden => AppError::NotFound(Resource::Poet),
            PoemError::MissingVerses => AppError::InvalidPoemData,
            PoemError::NoRandomPoem => AppError::RandomPoemUnavailable,
            PoemError::Store(error) => error.into(),
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        match &self {
            AppError::Database(cause) => {
                tracing::error!(stage = "query", error = %cause);
            }
            AppError::Search(cause) => {
                tracing::error!(stage = "search", error = %cause);
            }
            AppError::Unavailable(cause) => {
                tracing::warn!(stage = "unavailable", error = %cause);
            }
            AppError::NotFound(_)
            | AppError::Unauthorized
            | AppError::TooManyApiKeys
            | AppError::EmailTaken
            | AppError::InvalidPoemData
            | AppError::RandomPoemUnavailable
            | AppError::TooManyRequests
            | AppError::ProblemDetails(_) => {}
        }
        let problem_details = self.problem_details();
        let status = problem_details.status_code();
        let mut response = status.into_response();
        if status.is_server_error() {
            response.extensions_mut().insert(Arc::new(self));
        }
        response.extensions_mut().insert(problem_details);
        response
    }
}

fn type_url(code: &str) -> String {
    format!(
        "{PRODUCTION_SITE_URL}/errors/{}",
        code.to_lowercase().replace('_', "-")
    )
}

#[expect(
    clippy::expect_used,
    reason = "problem details built from fixed strings are always serializable"
)]
fn problem_details_body(problem_details: &ProblemDetails) -> String {
    serde_json::to_string(problem_details).expect("problem details are always serializable")
}

fn render(problem_details: ProblemDetails) -> Response {
    let status = problem_details.status_code();
    let mut response = (status, problem_details_body(&problem_details)).into_response();
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(PROBLEM_DETAILS_CONTENT_TYPE),
    );
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(NO_STORE_CACHE_CONTROL),
    );
    if status == StatusCode::SERVICE_UNAVAILABLE {
        response.headers_mut().insert(
            header::RETRY_AFTER,
            HeaderValue::from(UNAVAILABLE_RETRY_AFTER_SECONDS),
        );
    }
    response
}

pub async fn add_problem_details(request: Request, next: Next) -> Response {
    let instance = request.uri().path().to_string();
    let method = request.method().to_string();
    let response = next.run(request).await;
    let Some(problem_details) = response.extensions().get::<ProblemDetails>().cloned() else {
        return response;
    };
    if let Some(error) = response.extensions().get::<Arc<AppError>>() {
        sentry::capture(error, &problem_details.code, &method, &instance);
    }
    let mut rendered = render(ProblemDetails {
        instance,
        ..problem_details
    });
    for name in [
        RATE_LIMIT_LIMIT_HEADER,
        RATE_LIMIT_REMAINING_HEADER,
        RATE_LIMIT_RESET_HEADER,
    ] {
        if let Some(value) = response.headers().get(name) {
            rendered.headers_mut().insert(name, value.clone());
        }
    }
    rendered
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn derives_the_type_url_from_the_code() {
        assert_eq!(
            type_url("NOT_FOUND"),
            "https://qafiyah.com/errors/not-found"
        );
        assert_eq!(
            type_url("INTERNAL_SERVER_ERROR"),
            "https://qafiyah.com/errors/internal-server-error"
        );
    }

    #[test]
    fn every_resource_has_the_contract_message() {
        assert_eq!(
            Resource::Term(Taxonomy::Meter).not_found_detail(),
            "Meter not found"
        );
        assert_eq!(
            Resource::Term(Taxonomy::Collection).not_found_detail(),
            "Collection not found"
        );
        assert_eq!(
            Resource::Term(Taxonomy::PoemType).not_found_detail(),
            "Poem type not found"
        );
    }

    fn body(error: AppError, instance: &str) -> String {
        problem_details_body(&ProblemDetails {
            instance: instance.to_string(),
            ..error.problem_details()
        })
    }

    #[test]
    fn renders_all_problem_details_in_the_declared_member_order() {
        assert_eq!(
            body(
                AppError::NotFound(Resource::Term(Taxonomy::Meter)),
                "/v1/meters/zzzz"
            ),
            r#"{"type":"https://qafiyah.com/errors/not-found","title":"Resource not found","status":404,"code":"NOT_FOUND","instance":"/v1/meters/zzzz","detail":"Meter not found"}"#
        );
        assert_eq!(
            body(
                AppError::from(ProblemDetails::no_route(&Method::GET, "/v1/nope")),
                "/v1/nope"
            ),
            r#"{"type":"https://qafiyah.com/errors/not-found","title":"Resource not found","status":404,"code":"NOT_FOUND","instance":"/v1/nope","detail":"No route matches GET /v1/nope"}"#
        );
    }

    #[test]
    fn names_the_method_and_path_that_did_not_match() {
        let problem_details = ProblemDetails::no_route(&Method::GET, "/v1/nope");
        assert_eq!(problem_details.detail, "No route matches GET /v1/nope");
    }
}
