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
mod translations;
mod word_endings;

use std::sync::Arc;

use axum::Router;

use crate::test_support::{FakeSearch, state};

pub(crate) fn app_with(search: &Arc<FakeSearch>) -> Router {
    crate::app(state(search))
}
