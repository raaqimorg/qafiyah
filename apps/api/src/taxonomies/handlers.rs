use std::collections::HashMap;

use axum::Json;
use axum::extract::State;
use axum::response::Response;

use crate::http::error::{AppError, Resource};
use crate::http::extract::{SafePath, SafeQuery, TransliteratedSlug, invalid_path_slug};
use crate::http::response::{ItemResponse, ListResponse};
use crate::site::openapi::{ListErrors, LookupErrors};
use crate::state::AppState;
use crate::taxonomies::types::{Counted, CountedStats, PoemCountStats, PoemCounted};
use crate::translations;
use crate::translations::handlers::{Served, served, with_language};
use crate::translations::types::{
    LocaleParam, LocaleParams, OriginalName, TermKind, TermText, TermTranslation,
};

trait Kind: Copy {
    fn resource(self) -> Resource;
    fn log_field(self) -> &'static str;
}

impl Kind for Counted {
    fn resource(self) -> Resource {
        match self {
            Counted::Meters => Resource::Meter,
            Counted::Rhymes => Resource::Rhyme,
            Counted::Eras => Resource::Era,
            Counted::PoemTypes => Resource::PoemType,
        }
    }

    fn log_field(self) -> &'static str {
        match self {
            Counted::Meters => "meter",
            Counted::Rhymes => "rhyme",
            Counted::Eras => "era",
            Counted::PoemTypes => "poem_type",
        }
    }
}

impl Kind for PoemCounted {
    fn resource(self) -> Resource {
        match self {
            PoemCounted::Themes => Resource::Theme,
            PoemCounted::Collections => Resource::Collection,
        }
    }

    fn log_field(self) -> &'static str {
        match self {
            PoemCounted::Themes => "theme",
            PoemCounted::Collections => "collection",
        }
    }
}

fn term_kind_of_counted(kind: Counted) -> TermKind {
    match kind {
        Counted::Meters => TermKind::Meters,
        Counted::Rhymes => TermKind::Rhymes,
        Counted::Eras => TermKind::Eras,
        Counted::PoemTypes => TermKind::PoemTypes,
    }
}

fn term_kind_of_poem_counted(kind: PoemCounted) -> TermKind {
    match kind {
        PoemCounted::Themes => TermKind::Themes,
        PoemCounted::Collections => TermKind::Collections,
    }
}

async fn texts(
    state: &AppState,
    served: &Served,
    kind: TermKind,
) -> Result<HashMap<String, TermText>, AppError> {
    Ok(match served.locale() {
        Some(locale) => {
            translations::service::terms(state.translations.as_ref(), locale, kind).await?
        }
        None => HashMap::new(),
    })
}

fn translate(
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

fn listed<T: serde::Serialize>(served: &Served, rows: Vec<T>) -> Response {
    let count = u32::try_from(rows.len()).unwrap_or(u32::MAX);
    crate::observability::logging::record_results(u64::from(count));
    with_language(served, Json(ListResponse { data: rows }))
}

fn found<T: serde::Serialize>(mut served: Served, data: T, translated: bool) -> Response {
    if !translated {
        served = Served::Arabic;
    }
    with_language(&served, Json(ItemResponse { data }))
}

fn slug_of(raw: &str) -> Result<TransliteratedSlug, AppError> {
    TransliteratedSlug::parse(raw).map_err(|reason| invalid_path_slug(&reason))
}

async fn list_counted_kind(
    State(state): State<AppState>,
    kind: Counted,
    locale: Option<LocaleParam>,
) -> Result<Response, AppError> {
    let served = served(&state, locale.as_ref()).await?;
    let texts = texts(&state, &served, term_kind_of_counted(kind)).await?;
    let mut rows: Vec<CountedStats> = state
        .taxonomy
        .list_counted(kind)
        .await?
        .into_iter()
        .map(CountedStats::from)
        .collect();
    for row in &mut rows {
        row.translation = translate(&texts, &served, &row.slug, &mut row.name);
    }
    Ok(listed(&served, rows))
}

async fn get_counted_kind(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    kind: Counted,
    locale: Option<LocaleParam>,
) -> Result<Response, AppError> {
    let slug = slug_of(&raw)?;
    let slug = slug.as_str();
    tracing::Span::current().record(kind.log_field(), slug);
    let served = served(&state, locale.as_ref()).await?;
    let mut data = state
        .taxonomy
        .get_counted(kind, slug)
        .await?
        .map(CountedStats::from)
        .ok_or(AppError::NotFound(kind.resource()))?;
    let texts = texts(&state, &served, term_kind_of_counted(kind)).await?;
    data.translation = translate(&texts, &served, slug, &mut data.name);
    let translated = data.translation.is_some();
    Ok(found(served, data, translated))
}

async fn list_poem_counted_kind(
    State(state): State<AppState>,
    kind: PoemCounted,
    locale: Option<LocaleParam>,
) -> Result<Response, AppError> {
    let served = served(&state, locale.as_ref()).await?;
    let texts = texts(&state, &served, term_kind_of_poem_counted(kind)).await?;
    let mut rows: Vec<PoemCountStats> = state
        .taxonomy
        .list_by_poem_count(kind)
        .await?
        .into_iter()
        .map(PoemCountStats::from)
        .collect();
    for row in &mut rows {
        row.translation = translate(&texts, &served, &row.slug, &mut row.name);
    }
    Ok(listed(&served, rows))
}

async fn get_poem_counted_kind(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    kind: PoemCounted,
    locale: Option<LocaleParam>,
) -> Result<Response, AppError> {
    let slug = slug_of(&raw)?;
    let slug = slug.as_str();
    tracing::Span::current().record(kind.log_field(), slug);
    let served = served(&state, locale.as_ref()).await?;
    let mut data = state
        .taxonomy
        .get_by_poem_count(kind, slug)
        .await?
        .map(PoemCountStats::from)
        .ok_or(AppError::NotFound(kind.resource()))?;
    let texts = texts(&state, &served, term_kind_of_poem_counted(kind)).await?;
    data.translation = translate(&texts, &served, slug, &mut data.name);
    let translated = data.translation.is_some();
    Ok(found(served, data, translated))
}

#[utoipa::path(
    get,
    path = "/meters",
    tag = "meters",
    operation_id = "meters.list",
    description = "Every prosodic meter (al-buhur) with its poem and poet counts, in name order. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All meters.", body = ListResponse<CountedStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_meters(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_counted_kind(state, Counted::Meters, params.locale).await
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
        (status = 200, description = "The requested meter.", body = ItemResponse<CountedStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_meter(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_counted_kind(state, path, Counted::Meters, params.locale).await
}

#[utoipa::path(
    get,
    path = "/rhymes",
    tag = "rhymes",
    operation_id = "rhymes.list",
    description = "Every rhyme letter (al-qawafi) with its poem and poet counts, in a fixed letter order with the alif, hamza, and ta marbuta forms first. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All rhymes.", body = ListResponse<CountedStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_rhymes(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_counted_kind(state, Counted::Rhymes, params.locale).await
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
        (status = 200, description = "The requested rhyme.", body = ItemResponse<CountedStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_rhyme(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_counted_kind(state, path, Counted::Rhymes, params.locale).await
}

#[utoipa::path(
    get,
    path = "/eras",
    tag = "eras",
    operation_id = "eras.list",
    description = "Every literary era (al-usur al-adabiyya) with its poem and poet counts, oldest first, with the unknown era last. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All eras.", body = ListResponse<CountedStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_eras(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_counted_kind(state, Counted::Eras, params.locale).await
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
        (status = 200, description = "The requested era.", body = ItemResponse<CountedStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_era(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_counted_kind(state, path, Counted::Eras, params.locale).await
}

#[utoipa::path(
    get,
    path = "/themes",
    tag = "themes",
    operation_id = "themes.list",
    description = "Every theme (al-aghrad) with its poem count. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All themes.", body = ListResponse<PoemCountStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_themes(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_poem_counted_kind(state, PoemCounted::Themes, params.locale).await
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
        (status = 200, description = "The requested theme.", body = ItemResponse<PoemCountStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_theme(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_poem_counted_kind(state, path, PoemCounted::Themes, params.locale).await
}

#[utoipa::path(
    get,
    path = "/collections",
    tag = "collections",
    operation_id = "collections.list",
    description = "Every curated collection (al-dawawin) with its poem count. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All collections.", body = ListResponse<PoemCountStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_collections(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_poem_counted_kind(state, PoemCounted::Collections, params.locale).await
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
        (status = 200, description = "The requested collection.", body = ItemResponse<PoemCountStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_collection(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_poem_counted_kind(state, path, PoemCounted::Collections, params.locale).await
}

#[utoipa::path(
    get,
    path = "/poem-types",
    tag = "poem-types",
    operation_id = "poemTypes.list",
    description = "Every verse form (anwa' al-qasida) with its poem and poet counts, most poems first. Counts include primary readings only.",
    params(LocaleParams),
    responses(
        (status = 200, description = "All verse forms.", body = ListResponse<CountedStats>),
        ListErrors,
    ),
)]
pub(crate) async fn list_poem_types(
    state: State<AppState>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    list_counted_kind(state, Counted::PoemTypes, params.locale).await
}

#[utoipa::path(
    get,
    path = "/poem-types/{slug}",
    tag = "poem-types",
    operation_id = "poemTypes.get",
    description = "A verse form by slug, with its poem and poet counts.",
    params(
        ("slug" = String, Path, description = "The term's `slug`, from its list.", pattern = "^[a-z][a-z-]*$", example = "amudi"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested verse form.", body = ItemResponse<CountedStats>),
        LookupErrors,
    ),
)]
pub(crate) async fn get_poem_type(
    state: State<AppState>,
    path: SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    get_counted_kind(state, path, Counted::PoemTypes, params.locale).await
}
