use axum::Json;
use axum::extract::State;
use axum::response::Response;

use crate::features::feelings;
use crate::features::feelings::types::{Feeling, FeelingVerse, ListVersesQuery};
use crate::features::site::openapi::{ListErrors, LookupErrors};
use crate::features::translations::handlers::resolve_response_locale;
use crate::features::translations::types::{LocaleParams, ResponseLocale};
use crate::http::error::{AppError, Resource};
use crate::http::extract::{SafePath, SafeQuery, TransliteratedSlug, invalid_path_slug};
use crate::http::pagination::{ListScope, PageCursor};
use crate::http::response::{ItemResponse, ListResponse, PageResponse, with_content_language};
use crate::state::AppState;

async fn get_feeling(
    state: &AppState,
    raw: &str,
    locale: Option<&str>,
) -> Result<Feeling, AppError> {
    let slug = TransliteratedSlug::parse(raw).map_err(|reason| invalid_path_slug(&reason))?;
    tracing::Span::current().record("feeling_slug", slug.as_str());
    feelings::service::find_feeling_by_slug(
        state.feelings.as_ref(),
        state.translations.as_ref(),
        slug.as_str(),
        locale,
    )
    .await?
    .ok_or(AppError::NotFound(Resource::Feeling))
}

#[utoipa::path(
    get,
    path = "/feelings",
    tag = "feelings",
    operation_id = "feelings.list",
    summary = "List feelings",
    description = "The feelings of the Feelings Wheel in Arabic that have verses, as a flat list in tree order: each core feeling, then its children, each followed by its own children. Each item counts the verses of its whole branch.",
    params(LocaleParams),
    responses(
        (status = 200, description = "Every feeling with verses.", body = ListResponse<Feeling>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let data = feelings::service::list_feelings(
        state.feelings.as_ref(),
        state.translations.as_ref(),
        response_locale.locale(),
    )
    .await?;
    let count = u32::try_from(data.len()).unwrap_or(u32::MAX);
    crate::observability::logging::record_result_count(u64::from(count));
    Ok(with_content_language(
        response_locale.code(),
        Json(ListResponse { data }),
    ))
}

#[utoipa::path(
    get,
    path = "/feelings/{slug}",
    tag = "feelings",
    operation_id = "feelings.get",
    summary = "Get a feeling",
    description = "A feeling by slug, with the count of verses in its whole branch. A feeling with no verses is not found.",
    params(
        ("slug" = String, Path, description = "The feeling's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", max_length = 64, example = "alhuzn"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested feeling.", body = ItemResponse<Feeling>),
        LookupErrors,
    ),
)]
pub(crate) async fn get(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let mut response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let data = get_feeling(&state, &raw, response_locale.locale()).await?;
    if data.translation.is_none() {
        response_locale = ResponseLocale::Arabic;
    }
    Ok(with_content_language(
        response_locale.code(),
        Json(ItemResponse { data }),
    ))
}

#[utoipa::path(
    get,
    path = "/feelings/{slug}/verses",
    tag = "feelings",
    operation_id = "feelings.listVerses",
    summary = "List a feeling's verses",
    description = "A page of 30 classical verses that express the feeling or a feeling below it, the strongest first. Each verse appears once and names its strongest feeling in the branch. Pass the page's `nextCursor` or `previousCursor` as `cursor` for the page after or before it.",
    params(
        ("slug" = String, Path, description = "The feeling's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", max_length = 64, example = "alhuzn"),
        ListVersesQuery,
    ),
    responses(
        (status = 200, description = "A page of verses, with the cursors of the pages around it.", body = PageResponse<FeelingVerse>),
        LookupErrors,
    ),
)]
pub(crate) async fn list_verses(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<ListVersesQuery>,
    scope: ListScope,
) -> Result<Response, AppError> {
    let response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let feeling = get_feeling(&state, &raw, None).await?;
    let (cursor, page_number) = PageCursor::split(params.cursor, &scope);
    let verses = feelings::service::list_feeling_verses(
        state.feelings.as_ref(),
        state.translations.as_ref(),
        &feeling,
        cursor.as_ref(),
        response_locale.locale(),
    )
    .await?;
    let total_count = feeling.verse_count.cast_unsigned();
    crate::observability::logging::record_result_count(u64::from(total_count));
    Ok(with_content_language(
        response_locale.code(),
        Json(PageResponse::new(
            verses,
            page_number,
            &scope,
            total_count,
            |verse| verse,
        )),
    ))
}
