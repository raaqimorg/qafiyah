use std::collections::HashMap;

use axum::Json;
use axum::extract::State;
use axum::response::Response;
use serde::Deserialize;

use crate::feelings::types::{FeelingItem, FeelingNode, FeelingVerseItem};
use crate::http::error::{AppError, Resource};
use crate::http::extract::{SafePath, SafeQuery, TransliteratedSlug, invalid_path_slug};
use crate::http::pagination::{IdCursor, PageCursor};
use crate::http::response::{ItemResponse, ListResponse, PageResponse};
use crate::site::openapi::{ListErrors, LookupErrors};
use crate::state::AppState;
use crate::translations::handlers::{Served, served, with_language};
use crate::translations::types::{LocaleParam, LocaleParams, OriginalName, TermTranslation};
use crate::{feelings, translations};

pub const FEELING_VERSES_PER_PAGE: u32 = 30;

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct VersesParams {
    /// The `nextCursor` or `previousCursor` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    cursor: Option<IdCursor>,
    /// A language from GET /locales, for the verses and names in that language. Arabic when left out, `ar`, or a language that GET /locales does not list. The `Content-Language` header names the language returned.
    #[param(inline, example = "en")]
    locale: Option<LocaleParam>,
}

async fn items(
    state: &AppState,
    served: &Served,
    nodes: Vec<FeelingNode>,
) -> Result<Vec<FeelingItem>, AppError> {
    let texts = match served.locale() {
        Some(locale) => {
            translations::service::feelings(state.translations.as_ref(), locale).await?
        }
        None => HashMap::new(),
    };
    Ok(nodes
        .into_iter()
        .map(|node| {
            let text = texts.get(&node.slug);
            let mut item = FeelingItem::from(node);
            if let (Some(text), Some(locale)) = (text, served.locale()) {
                let original = std::mem::replace(&mut item.name, text.name.clone());
                item.translation = Some(TermTranslation {
                    locale: locale.to_string(),
                    description: text.description.clone(),
                    original: OriginalName { name: original },
                });
            }
            item
        })
        .collect())
}

async fn tree(state: &AppState) -> Result<Vec<FeelingNode>, AppError> {
    let all = state.feelings.all().await?;
    let counts = state.feelings.branch_counts().await?;
    Ok(feelings::service::nodes(&all, &counts))
}

fn find(nodes: Vec<FeelingNode>, raw: &str) -> Result<FeelingNode, AppError> {
    let slug = TransliteratedSlug::parse(raw).map_err(|reason| invalid_path_slug(&reason))?;
    tracing::Span::current().record("feeling", slug.as_str());
    nodes
        .into_iter()
        .find(|node| node.slug == slug.as_str())
        .ok_or(AppError::NotFound(Resource::Feeling))
}

#[utoipa::path(
    get,
    path = "/feelings",
    tag = "feelings",
    operation_id = "feelings.list",
    description = "The feelings of the Feelings Wheel in Arabic that have verses, as a flat list in tree order: each core feeling, then its children, each followed by its own children. Each item counts the verses of its whole branch.",
    params(LocaleParams),
    responses(
        (status = 200, description = "Every feeling with verses.", body = ListResponse<FeelingItem>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let served = served(&state, params.locale.as_ref()).await?;
    let rows = items(&state, &served, tree(&state).await?).await?;
    let count = u32::try_from(rows.len()).unwrap_or(u32::MAX);
    crate::observability::logging::record_results(u64::from(count));
    Ok(with_language(&served, Json(ListResponse { data: rows })))
}

#[utoipa::path(
    get,
    path = "/feelings/{slug}",
    tag = "feelings",
    operation_id = "feelings.get",
    description = "A feeling by slug, with the count of verses in its whole branch. A feeling with no verses is not found.",
    params(
        ("slug" = String, Path, description = "The feeling's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "alhuzn"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested feeling.", body = ItemResponse<FeelingItem>),
        LookupErrors,
    ),
)]
pub(crate) async fn get(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let mut served = served(&state, params.locale.as_ref()).await?;
    let node = find(tree(&state).await?, &raw)?;
    let data = items(&state, &served, vec![node])
        .await?
        .pop()
        .ok_or(AppError::NotFound(Resource::Feeling))?;
    if data.translation.is_none() {
        served = Served::Arabic;
    }
    Ok(with_language(&served, Json(ItemResponse { data })))
}

#[utoipa::path(
    get,
    path = "/feelings/{slug}/verses",
    tag = "feelings",
    operation_id = "feelings.verses",
    description = "A page of 30 classical verses that express the feeling or a feeling below it, the strongest first. Each verse appears once and names its strongest feeling in the branch. Pass the page's `nextCursor` or `previousCursor` as `cursor` for the page after or before it.",
    params(
        ("slug" = String, Path, description = "The feeling's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "alhuzn"),
        VersesParams,
    ),
    responses(
        (status = 200, description = "A page of verses, with the cursors of the pages around it.", body = PageResponse<FeelingVerseItem>),
        LookupErrors,
    ),
)]
pub(crate) async fn verses(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<VersesParams>,
) -> Result<Response, AppError> {
    let served = served(&state, params.locale.as_ref()).await?;
    let node = find(tree(&state).await?, &raw)?;
    let cursor = params.cursor.map(PageCursor::into_inner);
    let mut found = state
        .feelings
        .verses(node.id, cursor.as_ref(), FEELING_VERSES_PER_PAGE)
        .await?;
    let total = node.verse_count.cast_unsigned();
    if let Some(locale) = served.locale() {
        found.items =
            translations::service::feeling_verses(state.translations.as_ref(), locale, found.items)
                .await?;
    }
    crate::observability::logging::record_results(u64::from(total));
    Ok(with_language(
        &served,
        Json(PageResponse::new(found, total, FeelingVerseItem::from)),
    ))
}
