mod account;
mod cache;
mod catalog;
mod cors;
mod errors;
mod feelings;
mod go;
mod logging;
mod metrics;
mod parsing;
mod rate_limit;
mod routing;
mod search;
mod site;
mod traces;
mod word_endings;

use axum::Router;
use serde_json::{Value, json};

use crate::test_support::{FakeEs, state};

pub(crate) fn empty_hits() -> Value {
    json!({ "hits": { "total": { "value": 0 }, "hits": [] } })
}

pub(crate) fn app_with(es: &FakeEs) -> Router {
    crate::app(state(es))
}
