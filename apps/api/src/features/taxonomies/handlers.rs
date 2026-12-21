use std::collections::HashMap;

use axum::Json;
use axum::extract::State;
use axum::response::Response;

use crate::features::site::openapi::{ListErrors, LookupErrors};
use crate::features::taxonomies::types::{Taxonomy, TermStats};
use crate::features::translations;
use crate::features::translations::handlers::resolve_response_locale;
use crate::features::translations::types::{
    Locale, LocaleParams, OriginalName, ResponseLocale, TermTranslation, TermTranslationRow,
};
use crate::http::error::AppError;
use crate::http::extract::{SafePath, SafeQuery, TransliteratedSlug, invalid_path_slug};
use crate::http::response::{ItemResponse, ListResponse, with_content_language};
use crate::state::AppState;

async fn list_term_translations(
    state: &AppState,
    response_locale: &ResponseLocale,
    taxonomy: Taxonomy,
) -> Result<HashMap<String, TermTranslationRow>, AppError> {
    Ok(match response_locale.locale() {
        Some(locale) => {
            translations::service::list_term_translations(
                state.translations.as_ref(),
                locale,
                taxonomy,
            )
            .await?
        }
        None => HashMap::new(),
    })
}

fn translate_term(
    translation_rows: &HashMap<String, TermTranslationRow>,
    response_locale: &ResponseLocale,
    slug: &str,
    name: &mut String,
) -> Option<TermTranslation> {
    let (row, locale) = (translation_rows.get(slug)?, response_locale.locale()?);
    let original = std::mem::replace(name, row.name.clone());
    Some(TermTranslation {
        locale: locale.to_string(),
        description: row.description.clone(),
        original: OriginalName { name: original },
    })
}

fn build_list_response<T: serde::Serialize>(
    response_locale: &ResponseLocale,
    rows: Vec<T>,
) -> Response {
    let count = u32::try_from(rows.len()).unwrap_or(u32::MAX);
    crate::observability::logging::record_result_count(u64::from(count));
    with_content_language(response_locale.code(), Json(ListResponse { data: rows }))
}

fn build_item_response<T: serde::Serialize>(
    mut response_locale: ResponseLocale,
    data: T,
    is_translated: bool,
) -> Response {
    if !is_translated {
        response_locale = ResponseLocale::Arabic;
    }
    with_content_language(response_locale.code(), Json(ItemResponse { data }))
}

fn parse_slug(raw: &str) -> Result<TransliteratedSlug, AppError> {
    TransliteratedSlug::parse(raw).map_err(|reason| invalid_path_slug(&reason))
}

async fn list_terms(
    State(state): State<AppState>,
    taxonomy: Taxonomy,
    locale: Option<Locale>,
) -> Result<Response, AppError> {
    let response_locale = resolve_response_locale(&state, locale.as_ref()).await?;
    let translation_rows = list_term_translations(&state, &response_locale, taxonomy).await?;
    let mut terms = state.taxonomies.list(taxonomy).await?;
    for term in &mut terms {
        term.translation = translate_term(
            &translation_rows,
            &response_locale,
            &term.slug,
            &mut term.name,
        );
    }
    Ok(build_list_response(&response_locale, terms))
}

async fn get_term(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    taxonomy: Taxonomy,
    locale: Option<Locale>,
) -> Result<Response, AppError> {
    let slug = parse_slug(&raw)?;
    let slug = slug.as_str();
    tracing::Span::current().record(taxonomy.log_field(), slug);
    let response_locale = resolve_response_locale(&state, locale.as_ref()).await?;
    let mut term = state
        .taxonomies
        .find_by_slug(taxonomy, slug)
        .await?
        .ok_or(AppError::NotFound(taxonomy.resource()))?;
    let translation_rows = list_term_translations(&state, &response_locale, taxonomy).await?;
    term.translation = translate_term(&translation_rows, &response_locale, slug, &mut term.name);
    let is_translated = term.translation.is_some();
    Ok(build_item_response(response_locale, term, is_translated))
}

#[utoipa::path(
    get,
    path = "/meters",
    tag = "meters",
    operation_id = "meters.list",
    summary = "List meters",
    description = "Every prosodic meter (al-buhur) with its poem and poet counts, in name order. Counts include primary poems only.",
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
    summary = "Get a meter",
    description = "A meter by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", max_length = 64, example = "altawil"),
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
    summary = "List rhymes",
    description = "Every rhyme letter (al-qawafi) with its poem and poet counts, in a fixed letter order with the alif, hamza, and ta marbuta forms first. Counts include primary poems only.",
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
    summary = "Get a rhyme",
    description = "A rhyme letter by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", max_length = 64, example = "meem"),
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
    summary = "List eras",
    description = "Every literary era (al-usur al-adabiyya) with its poem and poet counts, oldest first, with the unknown era last. Counts include primary poems only.",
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
    summary = "Get an era",
    description = "An era by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", max_length = 64, example = "jahili"),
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
    summary = "List themes",
    description = "Every theme (al-aghrad) with its poem count. Counts include primary poems only.",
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
    summary = "Get a theme",
    description = "A theme by slug, with its poem count.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", max_length = 64, example = "alhikma"),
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
    summary = "List collections",
    description = "Every curated collection (al-dawawin) with its poem count. Counts include primary poems only.",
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
    summary = "Get a collection",
    description = "A collection by slug, with its poem count.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", max_length = 64, example = "almuallaqat"),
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
    summary = "List poem types",
    description = "Every poem type (anwa' al-qasida) with its poem and poet counts, most poems first. Counts include primary poems only.",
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
    summary = "Get a poem type",
    description = "A poem type by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", max_length = 64, example = "amudi"),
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
