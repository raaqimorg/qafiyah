use std::collections::HashMap;

use axum::Json;
use axum::extract::State;
use axum::response::Response;
use serde::Deserialize;

use crate::http::error::{AppError, Resource};
use crate::http::extract::{FourLetterSlug, NoParams, SafePath, SafeQuery, invalid_path_slug};
use crate::http::pagination::{IdCursor, PageCursor};
use crate::http::response::{ItemResponse, ListResponse, PageResponse};
use crate::site::openapi::{ListErrors, LookupErrors};
use crate::state::AppState;
use crate::translations;
use crate::translations::handlers::{Served, served, with_language};
use crate::translations::types::{EndingText, EndingTranslation, LocaleParam, LocaleParams};
use crate::word_endings::service::shorter_endings;
use crate::word_endings::types::{
    WordEnding, WordEndingDetail, WordEndingItem, WordEndingSlugEntry, WordEndingWordItem,
};

pub const WORD_ENDING_WORDS_PER_PAGE: u32 = 100;

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct WordsParams {
    /// The `nextCursor` or `previousCursor` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    cursor: Option<IdCursor>,
    /// A language from GET /locales, for each word's meaning in that language. The words stay Arabic. The `Content-Language` header names the language returned.
    #[param(inline, example = "en")]
    locale: Option<LocaleParam>,
}

fn items(endings: Vec<WordEnding>) -> Vec<WordEndingItem> {
    endings.into_iter().map(WordEndingItem::from).collect()
}

fn translation(
    texts: &HashMap<String, EndingText>,
    locale: &str,
    ending: &str,
) -> Option<EndingTranslation> {
    texts.get(ending).map(|text| EndingTranslation {
        locale: locale.to_string(),
        label: text.label.clone(),
        description: text.description.clone(),
    })
}

fn translate(texts: &HashMap<String, EndingText>, locale: &str, rows: &mut [WordEndingItem]) {
    for row in rows {
        row.translation = translation(texts, locale, &row.ending);
    }
}

async fn ending_texts(
    state: &AppState,
    served: &Served,
) -> Result<HashMap<String, EndingText>, AppError> {
    Ok(match served.locale() {
        Some(locale) => translations::service::endings(state.translations.as_ref(), locale).await?,
        None => HashMap::new(),
    })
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
    path = "/words",
    tag = "words",
    operation_id = "words.list",
    description = "The one-letter endings of the words in the catalog's poems, most words first. Each ending leads to the longer endings inside it.",
    params(LocaleParams),
    responses(
        (status = 200, description = "Every one-letter ending.", body = ListResponse<WordEndingItem>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let served = served(&state, params.locale.as_ref()).await?;
    let mut rows = items(state.word_endings.children(None).await?);
    if let Some(locale) = served.locale() {
        translate(&ending_texts(&state, &served).await?, locale, &mut rows);
    }
    crate::observability::logging::record_results(u64::try_from(rows.len()).unwrap_or(u64::MAX));
    Ok(with_language(&served, Json(ListResponse { data: rows })))
}

#[utoipa::path(
    get,
    path = "/words/slugs",
    tag = "words",
    operation_id = "words.listSlugs",
    description = "The slug of every ending of one to four letters that has a page, in the order of the endings.",
    responses(
        (status = 200, description = "Every ending slug.", body = ListResponse<WordEndingSlugEntry>),
        ListErrors,
    ),
)]
pub(crate) async fn list_slugs(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListResponse<WordEndingSlugEntry>>, AppError> {
    let rows: Vec<WordEndingSlugEntry> = state
        .word_endings
        .slugs()
        .await?
        .into_iter()
        .map(|slug| WordEndingSlugEntry { slug })
        .collect();
    crate::observability::logging::record_results(u64::try_from(rows.len()).unwrap_or(u64::MAX));
    Ok(Json(ListResponse { data: rows }))
}

#[utoipa::path(
    get,
    path = "/words/{slug}",
    tag = "words",
    operation_id = "words.get",
    description = "An ending by slug, with its word count, the shorter endings inside it, and the longer endings that have a page. An ending with fewer than 10 words is not found.",
    params(
        ("slug" = String, Path, description = "The ending's `slug`, from a list or another ending.", pattern = "^[a-zA-Z]{4}$", example = "zHmY"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested ending.", body = ItemResponse<WordEndingDetail>),
        LookupErrors,
    ),
)]
pub(crate) async fn get(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let ending = find(&state, &raw).await?;
    let mut served = served(&state, params.locale.as_ref()).await?;
    let wanted = shorter_endings(&ending.ending);
    let (mut shorter, longer) = tokio::try_join!(
        state.word_endings.among(&wanted),
        state.word_endings.children(Some(&ending.ending)),
    )?;
    shorter.sort_by_key(|item| item.ending.chars().count());
    let texts = ending_texts(&state, &served).await?;
    let (mut shorter, mut longer) = (items(shorter), items(longer));
    let own = served
        .locale()
        .and_then(|locale| translation(&texts, locale, &ending.ending));
    match served.locale() {
        Some(locale) if own.is_some() => {
            translate(&texts, locale, &mut shorter);
            translate(&texts, locale, &mut longer);
        }
        _ => served = Served::Arabic,
    }
    Ok(with_language(
        &served,
        Json(ItemResponse {
            data: WordEndingDetail {
                ending: ending.ending,
                slug: ending.slug,
                words_count: ending.words_count.cast_unsigned(),
                shorter,
                longer,
                translation: own,
            },
        }),
    ))
}

#[utoipa::path(
    get,
    path = "/words/{slug}/words",
    tag = "words",
    operation_id = "words.words",
    description = "A page of 100 words that end with the ending. The words that end a verse most often come first, then the words used most. Pass the page's `nextCursor` or `previousCursor` as `cursor` for the page after or before it.",
    params(
        ("slug" = String, Path, description = "The ending's `slug`, from a list or another ending.", pattern = "^[a-zA-Z]{4}$", example = "zHmY"),
        WordsParams,
    ),
    responses(
        (status = 200, description = "A page of words, with the cursors of the pages around it.", body = PageResponse<WordEndingWordItem>),
        LookupErrors,
    ),
)]
pub(crate) async fn words(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<WordsParams>,
) -> Result<Response, AppError> {
    let ending = find(&state, &raw).await?;
    let served = served(&state, params.locale.as_ref()).await?;
    let cursor = params.cursor.map(PageCursor::into_inner);
    let found = state
        .word_endings
        .words(&ending.ending, cursor.as_ref(), WORD_ENDING_WORDS_PER_PAGE)
        .await?;
    let total = ending.words_count.cast_unsigned();
    crate::observability::logging::record_results(u64::from(total));
    let glosses = match served.locale() {
        Some(locale) => {
            let words: Vec<String> = found.items.iter().map(|word| word.word.clone()).collect();
            translations::service::glosses(state.translations.as_ref(), locale, words).await?
        }
        None => HashMap::new(),
    };
    Ok(with_language(
        &served,
        Json(PageResponse::new(found, total, |word| {
            let gloss = glosses.get(&word.word).cloned();
            WordEndingWordItem {
                gloss,
                ..WordEndingWordItem::from(word)
            }
        })),
    ))
}
