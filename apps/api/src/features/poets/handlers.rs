use axum::Json;
use axum::extract::State;
use axum::response::Response;
use serde::Deserialize;

use crate::API_V1_PREFIX;
use crate::features::poets::service::{self, POETS_PER_PAGE};
use crate::features::poets::types::{
    Poet, PoetCursor, PoetListParams, PoetSitemapEntry, PoetSummary,
};
use crate::features::site::openapi::{ListErrors, LookupErrors};
use crate::features::translations;
use crate::features::translations::handlers::resolve_response_locale;
use crate::features::translations::types::{
    Locale, LocaleParams, NameTranslation, OriginalName, ResponseLocale,
};
use crate::http::cache::READ_CACHE_CONTROL;
use crate::http::error::{AppError, Resource};
use crate::http::extract::{
    FourLetterSlug, SafePath, SafeQuery, SearchQuery, TermFilter, invalid_path_slug,
    invalid_query_parameter,
};
use crate::http::pagination::{ListScope, NOT_A_CURSOR, PageCursor, SlugPageParams};
use crate::http::response::{
    ItemResponse, PageResponse, permanent_redirect, with_content_language,
};
use crate::state::AppState;

pub const POET_SLUGS_PER_PAGE: u32 = 45000;

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct PoetsParams {
    /// The `nextCursor` or `previousCursor` value of a page of this list. Leave it out for the first page.
    #[param(
        inline,
        example = "eyJhZnRlciI6eyJzY29yZSI6MS41LCJwb2VtQ291bnQiOjEwMCwibmFtZVNvcnQiOiLYstmH2YrYsSIsImlkIjoxfX0"
    )]
    cursor: Option<PoetCursor>,
    /// Narrow to the poets of these eras. Repeatable. Values are `slug` from GET /eras.
    #[serde(default)]
    #[param(inline, example = json!(["jahili"]))]
    era: TermFilter,
    /// Search poet names and nicknames, up to 100 characters. A poet is listed when every word matches the name or the nickname as a stem, or every word is the start of a word of them (two letters or more), or every word is within a typo of a word of the name. A typo is not allowed in a word of up to three letters; one is allowed from four letters and two from seven, and the first letter must be right.
    #[param(inline, example = "زهير بن أبي سلمى")]
    query: Option<SearchQuery>,
    /// A locale from GET /locales, for the names in that locale. With `en`, `query` also searches the English names. Arabic when left out, `ar`, or a locale that GET /locales does not list. The `Content-Language` header names the locale returned.
    #[param(inline, example = "en")]
    locale: Option<Locale>,
}

#[utoipa::path(
    get,
    path = "/poets",
    tag = "poets",
    operation_id = "poets.list",
    summary = "List poets",
    description = "A page of 30 poets with their poem counts, most poems first, then by name. Narrow to one era or several, or search names with `query`, which orders by relevance and keeps the same order for ties. Pass the page's `nextCursor` or `previousCursor` as `cursor` for the page after or before it, with the same `era` and `query`.",
    params(PoetsParams),
    responses(
        (status = 200, description = "A page of poets, with the cursors of the pages around it.", body = PageResponse<PoetSummary>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<PoetsParams>,
    scope: ListScope,
) -> Result<Response, AppError> {
    let response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let query = params
        .query
        .map(|text| text.as_str().to_owned())
        .unwrap_or_default();
    let (cursor, page_number) = PageCursor::split(params.cursor, &scope);
    if cursor
        .as_ref()
        .is_some_and(|cursor| cursor.key().score.is_some() == query.is_empty())
    {
        return Err(invalid_query_parameter("cursor", NOT_A_CURSOR));
    }
    let poets = service::list_poets(
        state.search.as_ref(),
        state.translations.as_ref(),
        &PoetListParams {
            query,
            eras: params.era.into_slugs(),
            cursor,
            page_size: POETS_PER_PAGE,
            locale: response_locale.locale().map(str::to_string),
        },
        response_locale.locale(),
    )
    .await?;
    crate::observability::logging::record_result_count(u64::from(poets.total_count));
    Ok(with_content_language(
        response_locale.code(),
        Json(PageResponse::new(
            poets.results,
            page_number,
            &scope,
            poets.total_count,
            |poet| poet,
        )),
    ))
}

#[utoipa::path(
    get,
    path = "/poets/slugs",
    tag = "poets",
    operation_id = "poets.listSlugs",
    summary = "List poet slugs",
    description = "The slug of every poet with at least one poem, with an avatar flag, 45,000 a page in catalog order, oldest entries first, for sitemaps and incremental crawling.",
    params(SlugPageParams),
    responses(
        (status = 200, description = "A page of poet slugs, each flagged with whether the poet has an avatar.", body = PageResponse<PoetSitemapEntry>),
        ListErrors,
    ),
)]
pub(crate) async fn list_slugs(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<SlugPageParams>,
    scope: ListScope,
) -> Result<Json<PageResponse<PoetSitemapEntry>>, AppError> {
    let (cursor, page_number) = PageCursor::split(params.cursor, &scope);
    let (slugs, total) = tokio::try_join!(
        state.poets.list_slugs(cursor.as_ref(), POET_SLUGS_PER_PAGE),
        state.poets.count()
    )?;
    crate::observability::logging::record_result_count(
        u64::try_from(slugs.items.len()).unwrap_or(u64::MAX),
    );
    Ok(Json(PageResponse::new(
        slugs,
        page_number,
        &scope,
        total.cast_unsigned(),
        |poet| poet,
    )))
}

#[utoipa::path(
    get,
    path = "/poets/{slug}",
    tag = "poets",
    operation_id = "poets.get",
    summary = "Get a poet",
    description = "A poet by slug, with nickname, biography, era, poem count, and whether an avatar image exists. A former slug of a poet merged into another answers 301 to the kept poet.",
    params(
        ("slug" = String, Path, description = "The poet's `slug`, from a list or search response.", pattern = "^[a-zA-Z]{4}$", example = "PAKT"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested poet.", body = ItemResponse<Poet>),
        (status = 301, description = "The slug is a former slug of a poet merged into another; `Location` names the kept poet, with the same `locale`.", headers(("Location" = String, description = "Path of the kept poet"))),
        LookupErrors,
    ),
)]
pub(crate) async fn get(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let slug = FourLetterSlug::parse(&raw).map_err(|reason| invalid_path_slug(&reason))?;
    let slug = slug.as_str();
    tracing::Span::current().record("poet_slug", slug);
    let Some(poet) = state.poets.find_by_slug(slug).await? else {
        let Some(kept) = state.poets.find_by_former_slug(slug).await? else {
            return Err(AppError::NotFound(Resource::Poet));
        };
        tracing::Span::current().record("kept_slug", kept.as_str());
        return Ok(permanent_redirect(
            &format!("{API_V1_PREFIX}/poets/{kept}{}", params.to_query_string()),
            READ_CACHE_CONTROL,
        ));
    };
    let mut response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let (mut data, original) = match response_locale.locale() {
        Some(locale) => {
            translations::service::translate_poet(state.translations.as_ref(), locale, poet).await?
        }
        None => (poet, None),
    };
    match (original, response_locale.locale()) {
        (Some(name), Some(locale)) => {
            data.translation = Some(NameTranslation {
                locale: locale.to_string(),
                original: OriginalName { name },
            });
        }
        _ => response_locale = ResponseLocale::Arabic,
    }
    Ok(with_content_language(
        response_locale.code(),
        Json(ItemResponse { data }),
    ))
}
