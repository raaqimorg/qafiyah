use axum::Json;
use axum::extract::State;
use axum::response::Response;

use crate::features::site::openapi::{ListErrors, LookupErrors};
use crate::features::translations::handlers::resolve_response_locale;
use crate::features::translations::types::{LocaleParams, ResponseLocale};
use crate::features::word_endings;
use crate::features::word_endings::types::{
    ListWordsQuery, WordEnding, WordEndingSitemapEntry, WordEndingSummary, WordEndingWord,
};
use crate::http::error::{AppError, Resource};
use crate::http::extract::{FourLetterSlug, NoParams, SafePath, SafeQuery, invalid_path_slug};
use crate::http::pagination::{ListScope, PageCursor};
use crate::http::response::{ItemResponse, ListResponse, PageResponse, with_content_language};
use crate::state::AppState;

async fn get_word_ending_summary(
    state: &AppState,
    raw: &str,
) -> Result<WordEndingSummary, AppError> {
    let slug = FourLetterSlug::parse(raw).map_err(|reason| invalid_path_slug(&reason))?;
    tracing::Span::current().record("word_ending_slug", slug.as_str());
    state
        .word_endings
        .find_by_slug(slug.as_str())
        .await?
        .ok_or(AppError::NotFound(Resource::WordEnding))
}

#[utoipa::path(
    get,
    path = "/word-endings",
    tag = "word-endings",
    operation_id = "wordEndings.list",
    summary = "List word endings",
    description = "The one-letter word endings of the words in the catalog's poems, most words first. Each word ending leads to the longer word endings inside it.",
    params(LocaleParams),
    responses(
        (status = 200, description = "Every one-letter word ending.", body = ListResponse<WordEndingSummary>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let data = word_endings::service::list_word_endings(
        state.word_endings.as_ref(),
        state.translations.as_ref(),
        response_locale.locale(),
    )
    .await?;
    crate::observability::logging::record_result_count(
        u64::try_from(data.len()).unwrap_or(u64::MAX),
    );
    Ok(with_content_language(
        response_locale.code(),
        Json(ListResponse { data }),
    ))
}

#[utoipa::path(
    get,
    path = "/word-endings/slugs",
    tag = "word-endings",
    operation_id = "wordEndings.listSlugs",
    summary = "List word-ending slugs",
    description = "The slug of every word ending of one to four letters that has a page, in the order of the word endings.",
    responses(
        (status = 200, description = "Every word ending slug.", body = ListResponse<WordEndingSitemapEntry>),
        ListErrors,
    ),
)]
pub(crate) async fn list_slugs(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListResponse<WordEndingSitemapEntry>>, AppError> {
    let data: Vec<WordEndingSitemapEntry> = state
        .word_endings
        .list_slugs()
        .await?
        .into_iter()
        .map(|slug| WordEndingSitemapEntry { slug })
        .collect();
    crate::observability::logging::record_result_count(
        u64::try_from(data.len()).unwrap_or(u64::MAX),
    );
    Ok(Json(ListResponse { data }))
}

#[utoipa::path(
    get,
    path = "/word-endings/{slug}",
    tag = "word-endings",
    operation_id = "wordEndings.get",
    summary = "Get a word ending",
    description = "A word ending by slug, with its word count, the shorter word endings inside it, and the longer word endings that have a page. A word ending with fewer than 10 words is not found.",
    params(
        ("slug" = String, Path, description = "The word ending's `slug`, from a list or another word ending.", pattern = "^[a-zA-Z]{4}$", example = "zHmY"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested word ending.", body = ItemResponse<WordEnding>),
        LookupErrors,
    ),
)]
pub(crate) async fn get(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let summary = get_word_ending_summary(&state, &raw).await?;
    let mut response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let data = word_endings::service::build_word_ending(
        state.word_endings.as_ref(),
        state.translations.as_ref(),
        summary,
        response_locale.locale(),
    )
    .await?;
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
    path = "/word-endings/{slug}/words",
    tag = "word-endings",
    operation_id = "wordEndings.listWords",
    summary = "List a word ending's words",
    description = "A page of 100 words that end with the word ending. The words that end a verse most often come first, then the words used most. Pass the page's `nextCursor` or `previousCursor` as `cursor` for the page after or before it.",
    params(
        ("slug" = String, Path, description = "The word ending's `slug`, from a list or another word ending.", pattern = "^[a-zA-Z]{4}$", example = "zHmY"),
        ListWordsQuery,
    ),
    responses(
        (status = 200, description = "A page of words, with the cursors of the pages around it.", body = PageResponse<WordEndingWord>),
        LookupErrors,
    ),
)]
pub(crate) async fn list_words(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<ListWordsQuery>,
    scope: ListScope,
) -> Result<Response, AppError> {
    let summary = get_word_ending_summary(&state, &raw).await?;
    let response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let (cursor, page_number) = PageCursor::split(params.cursor, &scope);
    let words = word_endings::service::list_word_ending_words(
        state.word_endings.as_ref(),
        state.translations.as_ref(),
        &summary.ending,
        cursor.as_ref(),
        response_locale.locale(),
    )
    .await?;
    crate::observability::logging::record_result_count(u64::from(summary.word_count));
    Ok(with_content_language(
        response_locale.code(),
        Json(PageResponse::new(
            words,
            page_number,
            &scope,
            summary.word_count,
            |word| word,
        )),
    ))
}
