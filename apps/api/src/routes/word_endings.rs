use axum::Json;
use axum::extract::State;
use serde::Deserialize;

use crate::constants::WORD_ENDING_WORDS_PER_PAGE;
use crate::contract::word_endings::{
    WordEndingDetail, WordEndingItem, WordEndingSlugEntry, WordEndingWordItem,
};
use crate::domain::word_endings::{WordEnding, shorter_endings};
use crate::envelope::{ItemEnvelope, ListEnvelope, PageEnvelope};
use crate::error::{AppError, Resource};
use crate::extract::{SafePath, SafeQuery, invalid_path_slug};
use crate::openapi::{ListErrors, LookupErrors};
use crate::params::{FourLetterSlug, IdCursor, NoParams, PageCursor};
use crate::state::AppState;

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct WordsParams {
    /// The `next` or `prev` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    cursor: Option<IdCursor>,
}

fn items(endings: Vec<WordEnding>) -> Vec<WordEndingItem> {
    endings.into_iter().map(WordEndingItem::from).collect()
}

async fn find(state: &AppState, raw: &str) -> Result<WordEnding, AppError> {
    let slug = FourLetterSlug::parse(raw).map_err(|reason| invalid_path_slug(&reason))?;
    tracing::Span::current().record("word_ending", slug.as_str());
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
    description = "The one-letter endings of the words in the catalog's poems, most words first. Each ending leads to the longer endings inside it.",
    responses(
        (status = 200, description = "Every one-letter ending.", body = ListEnvelope<WordEndingItem>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<WordEndingItem>>, AppError> {
    let rows = items(state.word_endings.children(None).await?);
    crate::log::record_results(u64::try_from(rows.len()).unwrap_or(u64::MAX));
    Ok(Json(ListEnvelope { data: rows }))
}

#[utoipa::path(
    get,
    path = "/word-endings/slugs",
    tag = "word-endings",
    operation_id = "wordEndings.listSlugs",
    description = "The slug of every ending of one to four letters that has a page, in the order of the endings.",
    responses(
        (status = 200, description = "Every ending slug.", body = ListEnvelope<WordEndingSlugEntry>),
        ListErrors,
    ),
)]
pub(crate) async fn list_slugs(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<WordEndingSlugEntry>>, AppError> {
    let rows: Vec<WordEndingSlugEntry> = state
        .word_endings
        .slugs()
        .await?
        .into_iter()
        .map(|slug| WordEndingSlugEntry { slug })
        .collect();
    crate::log::record_results(u64::try_from(rows.len()).unwrap_or(u64::MAX));
    Ok(Json(ListEnvelope { data: rows }))
}

#[utoipa::path(
    get,
    path = "/word-endings/{slug}",
    tag = "word-endings",
    operation_id = "wordEndings.get",
    description = "An ending by slug, with its word count, the shorter endings inside it, and the longer endings that have a page. An ending with fewer than 10 words is not found.",
    params(
        ("slug" = String, Path, description = "The ending's `slug`, from a list or another ending.", pattern = "^[a-zA-Z]{4}$", example = "zHmY"),
    ),
    responses(
        (status = 200, description = "The requested ending.", body = ItemEnvelope<WordEndingDetail>),
        LookupErrors,
    ),
)]
pub(crate) async fn get(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ItemEnvelope<WordEndingDetail>>, AppError> {
    let ending = find(&state, &raw).await?;
    let wanted = shorter_endings(&ending.ending);
    let (mut shorter, longer) = tokio::try_join!(
        state.word_endings.among(&wanted),
        state.word_endings.children(Some(&ending.ending)),
    )?;
    shorter.sort_by_key(|item| item.ending.chars().count());
    Ok(Json(ItemEnvelope {
        data: WordEndingDetail {
            ending: ending.ending,
            slug: ending.slug,
            words_count: ending.words_count.cast_unsigned(),
            shorter: items(shorter),
            longer: items(longer),
        },
    }))
}

#[utoipa::path(
    get,
    path = "/word-endings/{slug}/words",
    tag = "word-endings",
    operation_id = "wordEndings.words",
    description = "A page of 100 words that end with the ending. The words that end a verse most often come first, then the words used most. Pass the page's `next` or `prev` as `cursor` for the page after or before it.",
    params(
        ("slug" = String, Path, description = "The ending's `slug`, from a list or another ending.", pattern = "^[a-zA-Z]{4}$", example = "zHmY"),
        WordsParams,
    ),
    responses(
        (status = 200, description = "A page of words, with the cursors of the pages around it.", body = PageEnvelope<WordEndingWordItem>),
        LookupErrors,
    ),
)]
pub(crate) async fn words(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<WordsParams>,
) -> Result<Json<PageEnvelope<WordEndingWordItem>>, AppError> {
    let ending = find(&state, &raw).await?;
    let cursor = params.cursor.map(PageCursor::into_inner);
    let found = state
        .word_endings
        .words(&ending.ending, cursor.as_ref(), WORD_ENDING_WORDS_PER_PAGE)
        .await?;
    let total = ending.words_count.cast_unsigned();
    crate::log::record_results(u64::from(total));
    Ok(Json(PageEnvelope::new(
        found,
        total,
        WordEndingWordItem::from,
    )))
}
