pub mod config;
pub mod database;
pub mod features;
pub mod http;
pub mod observability;
pub mod rate_limit;
pub mod state;

#[cfg(test)]
pub mod test_support;

use std::future::Future;
use std::net::SocketAddr;
use std::time::Duration;

use axum::error_handling::HandleErrorLayer;
use axum::extract::OriginalUri;
use axum::http::Method;
use axum::middleware::{from_fn, from_fn_with_state};
use axum::routing::{any, get};
use axum::{BoxError, Router};
use tower::ServiceBuilder;
use tower::timeout::TimeoutLayer;
use tower::timeout::error::Elapsed;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::features::{
    accounts, feelings, poems, poets, search, short_links, site, taxonomies, translations,
    word_endings,
};
use crate::http::error::{AppError, ProblemDetails};
use crate::state::AppState;

pub const API_V1_PREFIX: &str = "/v1";
pub const REQUEST_DEADLINE_SECONDS: u64 = 6;

fn build_contract() -> (Router<AppState>, utoipa::openapi::OpenApi) {
    OpenApiRouter::with_openapi(<site::openapi::ApiDoc as utoipa::OpenApi>::openapi())
        .routes(routes!(taxonomies::handlers::list_meters))
        .routes(routes!(taxonomies::handlers::get_meter))
        .routes(routes!(taxonomies::handlers::list_rhymes))
        .routes(routes!(taxonomies::handlers::get_rhyme))
        .routes(routes!(taxonomies::handlers::list_eras))
        .routes(routes!(taxonomies::handlers::get_era))
        .routes(routes!(taxonomies::handlers::list_themes))
        .routes(routes!(taxonomies::handlers::get_theme))
        .routes(routes!(taxonomies::handlers::list_collections))
        .routes(routes!(taxonomies::handlers::get_collection))
        .routes(routes!(taxonomies::handlers::list_poem_types))
        .routes(routes!(taxonomies::handlers::get_poem_type))
        .routes(routes!(feelings::handlers::list))
        .routes(routes!(feelings::handlers::get))
        .routes(routes!(feelings::handlers::list_verses))
        .routes(routes!(word_endings::handlers::list))
        .routes(routes!(word_endings::handlers::list_slugs))
        .routes(routes!(word_endings::handlers::get))
        .routes(routes!(word_endings::handlers::list_words))
        .routes(routes!(translations::handlers::list))
        .routes(routes!(poems::handlers::list))
        .routes(routes!(poems::handlers::list_slugs))
        .routes(routes!(poems::handlers::count))
        .routes(routes!(poems::handlers::list_facets))
        .routes(routes!(poems::handlers::get))
        .routes(routes!(poets::handlers::list))
        .routes(routes!(poets::handlers::list_slugs))
        .routes(routes!(poets::handlers::get))
        .routes(routes!(search::handlers::search))
        .split_for_parts()
}

fn contract() -> (Router<AppState>, utoipa::openapi::OpenApi) {
    let (router, mut doc) = build_contract();
    site::openapi::finish_document(&mut doc);
    (router, doc)
}

pub fn build_openapi_document() -> utoipa::openapi::OpenApi {
    contract().1
}

async fn deadline_passed(error: BoxError) -> AppError {
    if error.is::<Elapsed>() {
        AppError::Unavailable("the request passed its deadline".to_string())
    } else {
        ProblemDetails::internal("Internal server error").into()
    }
}

pub fn app(state: AppState) -> Router {
    let contract = contract().0;

    let cached = contract
        .merge(site::spec::router())
        .layer(from_fn(http::cache::add_etag));

    let no_store = Router::new()
        .merge(poems::handlers::no_store_router())
        .merge(short_links::handlers::router())
        .route("/", get(|| async { site::handlers::redirect_to_docs() }));

    let limited = cached
        .merge(no_store)
        .method_not_allowed_fallback(method_not_allowed)
        .fallback(no_route)
        .layer(from_fn_with_state(
            state.clone(),
            rate_limit::layer::limit_requests,
        ));

    let limited_slash = Router::new()
        .route(&format!("{API_V1_PREFIX}/"), any(no_route))
        .layer(from_fn_with_state(
            state.clone(),
            rate_limit::layer::limit_requests,
        ));

    Router::new()
        .nest(API_V1_PREFIX, limited)
        .merge(limited_slash)
        .merge(site::spec::script_router())
        .nest(
            accounts::handlers::ACCOUNT_PREFIX,
            accounts::handlers::with_internal_api_key_guard(
                accounts::handlers::router(),
                state.clone(),
            ),
        )
        .merge(site::handlers::router())
        .fallback(no_route)
        .layer(
            ServiceBuilder::new()
                .layer(HandleErrorLayer::new(deadline_passed))
                .layer(TimeoutLayer::new(Duration::from_secs(
                    REQUEST_DEADLINE_SECONDS,
                ))),
        )
        .layer(from_fn(http::error::add_problem_details))
        .layer(PropagateRequestIdLayer::x_request_id())
        .layer(observability::logging::trace())
        .layer(SetRequestIdLayer::x_request_id(MakeRequestUuid))
        .layer(from_fn(http::cors::add_cors_headers))
        .layer(from_fn_with_state(
            state.metrics.clone(),
            observability::metrics::layer,
        ))
        .with_state(state)
}

pub async fn shutdown_signal() {
    let interrupt = async {
        let _interrupt = tokio::signal::ctrl_c().await;
    };
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut stream) => {
                stream.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    tokio::select! {
        () = interrupt => {},
        () = terminate => {},
    }
    tracing::info!(stage = "draining");
}

async fn no_route(method: Method, OriginalUri(uri): OriginalUri) -> AppError {
    AppError::from(ProblemDetails::no_route(&method, uri.path()))
}

async fn method_not_allowed(method: Method, uri: OriginalUri) -> AppError {
    AppError::from(ProblemDetails::method_not_allowed(&method, uri.path()))
}

pub async fn serve<F>(
    listener: tokio::net::TcpListener,
    app: Router,
    shutdown: F,
) -> std::io::Result<()>
where
    F: Future<Output = ()> + Send + 'static,
{
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown)
    .await
}

#[cfg(test)]
mod tests {
    use std::net::SocketAddr;
    use std::sync::Arc;
    use std::time::Duration;

    use axum::Router;
    use axum::extract::ConnectInfo;
    use axum::routing::get;
    use tokio::sync::{Notify, oneshot};

    #[tokio::test]
    async fn shutdown_drains_an_in_flight_request() {
        let entered = Arc::new(Notify::new());
        let release = Arc::new(Notify::new());
        let app = Router::new().route("/slow", {
            let entered = entered.clone();
            let release = release.clone();
            get(move || {
                let entered = entered.clone();
                let release = release.clone();
                async move {
                    entered.notify_one();
                    release.notified().await;
                    "done"
                }
            })
        });

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("an ephemeral port");
        let address = listener.local_addr().expect("a bound address");
        let (signal, on_signal) = oneshot::channel::<()>();
        let server = tokio::spawn(super::serve(listener, app, async move {
            let _result = on_signal.await;
        }));

        let request =
            tokio::spawn(async move { reqwest::get(format!("http://{address}/slow")).await });
        entered.notified().await;

        signal.send(()).expect("the server is still listening");
        tokio::time::sleep(Duration::from_millis(50)).await;
        release.notify_one();

        let response = tokio::time::timeout(Duration::from_secs(5), request)
            .await
            .expect("an in-flight request must not be cut by the signal")
            .expect("the request task")
            .expect("a response");
        assert_eq!(response.status(), 200);

        tokio::time::timeout(Duration::from_secs(5), server)
            .await
            .expect("the server must return once it has drained")
            .expect("the server task")
            .expect("a clean shutdown");
    }

    #[tokio::test]
    async fn shutdown_closes_an_idle_keep_alive_connection() {
        let app = Router::new().route("/ping", get(|| async { "pong" }));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("an ephemeral port");
        let address = listener.local_addr().expect("a bound address");
        let (signal, on_signal) = oneshot::channel::<()>();
        let server = tokio::spawn(super::serve(listener, app, async move {
            let _result = on_signal.await;
        }));

        let client = reqwest::Client::new();
        let body = client
            .get(format!("http://{address}/ping"))
            .send()
            .await
            .expect("a response")
            .text()
            .await
            .expect("a body");
        assert_eq!(body, "pong");

        signal.send(()).expect("the server is still listening");
        tokio::time::timeout(Duration::from_secs(5), server)
            .await
            .expect("an idle keep-alive connection must not hold the drain open")
            .expect("the server task")
            .expect("a clean shutdown");
        drop(client);
    }

    #[tokio::test]
    async fn serve_hands_each_request_its_peer_address() {
        let app = Router::new().route(
            "/peer",
            get(|ConnectInfo(peer): ConnectInfo<SocketAddr>| async move { peer.ip().to_string() }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("an ephemeral port");
        let address = listener.local_addr().expect("a bound address");
        let server = tokio::spawn(super::serve(listener, app, std::future::pending()));

        let response = reqwest::get(format!("http://{address}/peer"))
            .await
            .expect("a response");
        assert_eq!(response.status(), 200);
        assert_eq!(response.text().await.expect("a body"), "127.0.0.1");
        server.abort();
    }

    #[tokio::test]
    async fn the_assembled_router_answers_the_health_probe() {
        let search_index = crate::test_support::FakeSearchIndex::empty();
        let app = super::app(crate::test_support::state(&search_index));
        let sent =
            crate::test_support::send_request(app, crate::test_support::request("GET", "/healthz"))
                .await;
        assert_eq!(sent.status, axum::http::StatusCode::OK);
        assert_eq!(sent.body, "ok");
        assert_eq!(sent.headers["cache-control"], "no-store");
    }
}
