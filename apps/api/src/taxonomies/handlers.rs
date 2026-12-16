use std::collections::HashMap;

use axum::Json;
use axum::extract::State;
use axum::response::Response;

use crate::http::error::AppError;
use crate::http::extract::{SafePath, SafeQuery, TransliteratedSlug, invalid_path_slug};
use crate::http::response::{ItemResponse, ListResponse};
use crate::site::openapi::{ListErrors, LookupErrors};
use crate::state::AppState;
use crate::taxonomies::types::{Taxonomy, TermStats};
use crate::translations;
use crate::translations::handlers::{Served, served, with_language};
use crate::translations::types::{
    LocaleParam, LocaleParams, OriginalName, TermText, TermTranslation,
};

async fn list_term_translations(
    state: &AppState,
    served: &Served,
    taxonomy: Taxonomy,
) -> Result<HashMap<String, TermText>, AppError> {
    Ok(match served.locale() {
        Some(locale) => {
            translations::service::terms(state.translations.as_ref(), locale, taxonomy).await?
        }
        None => HashMap::new(),
    })
}

fn translate_term(
    texts: &HashMap<String, TermText>,
    served: &Served,
    slug: &str,
    name: &mut String,
) -> Option<TermTranslation> {
    let (text, locale) = (texts.get(slug)?, served.locale()?);
    let original = std::mem::replace(name, text.name.clone());
    Some(TermTranslation {
        locale: locale.to_string(),
        description: text.description.clone(),
        original: OriginalName { name: original },
    })
}

fn build_list_response<T: serde::Serialize>(served: &Served, rows: Vec<T>) -> Response {
    let count = u32::try_from(rows.len()).unwrap_or(u32::MAX);
    crate::observability::logging::record_results(u64::from(count));
    with_language(served, Json(ListResponse { data: rows }))
}

fn build_item_response<T: serde::Serialize>(
    mut served: Served,
    data: T,
    translated: bool,
) -> Response {
    if !translated {
        served = Served::Arabic;
    }
    with_language(&served, Json(ItemResponse { data }))
}

fn parse_slug(raw: &str) -> Result<TransliteratedSlug, AppError> {
    TransliteratedSlug::parse(raw).map_err(|reason| invalid_path_slug(&reason))
}

async fn list_terms(
    State(state): State<AppState>,
    taxonomy: Taxonomy,
    locale: Option<LocaleParam>,
) -> Result<Response, AppError> {
    let served = served(&state, locale.as_ref()).await?;
    let texts = list_term_translations(&state, &served, taxonomy).await?;
    let mut terms = state.taxonomies.list(taxonomy).await?;
    for term in &mut terms {
        term.translation = translate_term(&texts, &served, &term.slug, &mut term.name);
    }
    Ok(build_list_response(&served, terms))
}

async fn get_term(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    taxonomy: Taxonomy,
    locale: Option<LocaleParam>,
) -> Result<Response, AppError> {
    let slug = parse_slug(&raw)?;
    let slug = slug.as_str();
    tracing::Span::current().record(taxonomy.log_field(), slug);
    let served = served(&state, locale.as_ref()).await?;
    let mut term = state
        .taxonomies
        .find_by_slug(taxonomy, slug)
        .await?
        .ok_or(AppError::NotFound(taxonomy.resource()))?;
    let texts = list_term_translations(&state, &served, taxonomy).await?;
    term.translation = translate_term(&texts, &served, slug, &mut term.name);
    let translated = term.translation.is_some();
    Ok(build_item_response(served, term, translated))
}

#[utoipa::path(
    get,
    path = "/meters",
    tag = "meters",
    operation_id = "meters.list",
    description = "Every prosodic meter (al-buhur) with its poem and poet counts, in name order. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All meters.", body = ListResponse<TermStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_meters(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_terms(state, Taxonomy::Meter, params.locale).await
}

#[utoipa::path(
    get,
    path = "/meters/{slug}",
    tag = "meters",
    operation_id = "meters.get",
    description = "A meter by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "altawil"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested meter.", body = ItemResponse<TermStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_meter(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_term(state, path, Taxonomy::Meter, params.locale).await
}

#[utoipa::path(
    get,
    path = "/rhymes",
    tag = "rhymes",
    operation_id = "rhymes.list",
    description = "Every rhyme letter (al-qawafi) with its poem and poet counts, in a fixed letter order with the alif, hamza, and ta marbuta forms first. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All rhymes.", body = ListResponse<TermStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_rhymes(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_terms(state, Taxonomy::Rhyme, params.locale).await
}

#[utoipa::path(
    get,
    path = "/rhymes/{slug}",
    tag = "rhymes",
    operation_id = "rhymes.get",
    description = "A rhyme letter by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "meem"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested rhyme.", body = ItemResponse<TermStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_rhyme(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_term(state, path, Taxonomy::Rhyme, params.locale).await
}

#[utoipa::path(
    get,
    path = "/eras",
    tag = "eras",
    operation_id = "eras.list",
    description = "Every literary era (al-usur al-adabiyya) with its poem and poet counts, oldest first, with the unknown era last. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All eras.", body = ListResponse<TermStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_eras(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_terms(state, Taxonomy::Era, params.locale).await
}

#[utoipa::path(
    get,
    path = "/eras/{slug}",
    tag = "eras",
    operation_id = "eras.get",
    description = "An era by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "jahili"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested era.", body = ItemResponse<TermStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_era(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_term(state, path, Taxonomy::Era, params.locale).await
}

#[utoipa::path(
    get,
    path = "/themes",
    tag = "themes",
    operation_id = "themes.list",
    description = "Every theme (al-aghrad) with its poem count. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All themes.", body = ListResponse<TermStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_themes(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_terms(state, Taxonomy::Theme, params.locale).await
}

#[utoipa::path(
    get,
    path = "/themes/{slug}",
    tag = "themes",
    operation_id = "themes.get",
    description = "A theme by slug, with its poem count.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "alhikma"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested theme.", body = ItemResponse<TermStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_theme(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_term(state, path, Taxonomy::Theme, params.locale).await
}

#[utoipa::path(
    get,
    path = "/collections",
    tag = "collections",
    operation_id = "collections.list",
    description = "Every curated collection (al-dawawin) with its poem count. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All collections.", body = ListResponse<TermStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_collections(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_terms(state, Taxonomy::Collection, params.locale).await
}

#[utoipa::path(
    get,
    path = "/collections/{slug}",
    tag = "collections",
    operation_id = "collections.get",
    description = "A collection by slug, with its poem count.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "almuallaqat"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested collection.", body = ItemResponse<TermStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_collection(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_term(state, path, Taxonomy::Collection, params.locale).await
}

#[utoipa::path(
    get,
    path = "/poem-types",
    tag = "poem-types",
    operation_id = "poemTypes.list",
    description = "Every poem type (anwa' al-qasida) with its poem and poet counts, most poems first. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All poem types.", body = ListResponse<TermStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_poem_types(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_terms(state, Taxonomy::PoemType, params.locale).await
}

#[utoipa::path(
    get,
    path = "/poem-types/{slug}",
    tag = "poem-types",
    operation_id = "poemTypes.get",
    description = "A poem type by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "amudi"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested poem type.", body = ItemResponse<TermStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_poem_type(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_term(state, path, Taxonomy::PoemType, params.locale).await
}
