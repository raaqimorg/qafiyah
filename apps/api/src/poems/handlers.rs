use axum::extract::State;
use axum::http::{HeaderValue, header};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use rand::RngExt;
use serde::Deserialize;

use crate::http::cache::{NO_STORE_CACHE_CONTROL, READ_CACHE_CONTROL};
use crate::http::error::{AppError, Resource};
use crate::http::extract::{
    FourLetterSlug, NoParams, PoetFilter, SafePath, SafeQuery, TermFilter, invalid_path_slug,
};
use crate::http::pagination::{IdCursor, PageCursor, SlugPageParams};
use crate::http::response::{ItemResponse, PageResponse, permanent_redirect};
use crate::poems::service::POEMS_PER_PAGE;
use crate::poems::types::{
    Facets, PoemDetail, PoemFilters, PoemListItem, RandomPoemOption, RandomPoemOptionParam,
    TotalCount,
};
use crate::site::openapi::{ListErrors, LookupErrors};
use crate::state::AppState;
use crate::translations::handlers::{Served, served, with_language};
use crate::translations::types::{LocaleParam, LocaleParams};
use crate::{API_V1_PREFIX, poems, translations};

pub const SITEMAP_POEMS_PER_SHARD: u32 = 45000;

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct PoemsParams {
    /// The `nextCursor` or `previousCursor` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    cursor: Option<IdCursor>,
    /// Filter by poet. Repeatable. Values are `slug` from GET /poets.
    #[serde(default)]
    #[param(inline, example = json!(["PAKT"]))]
    poet: PoetFilter,
    /// Filter by era. Repeatable. Values are `slug` from GET /eras.
    #[serde(default)]
    #[param(inline, example = json!(["jahili"]))]
    era: TermFilter,
    /// Filter by theme. Repeatable. Values are `slug` from GET /themes.
    #[serde(default)]
    #[param(inline, example = json!(["alhikma"]))]
    theme: TermFilter,
    /// Filter by meter. Repeatable. Values are `slug` from GET /meters.
    #[serde(default)]
    #[param(inline, example = json!(["altawil"]))]
    meter: TermFilter,
    /// Filter by rhyme. Repeatable. Values are `slug` from GET /rhymes.
    #[serde(default)]
    #[param(inline, example = json!(["meem"]))]
    rhyme: TermFilter,
    /// Filter by collection. Repeatable. Values are `slug` from GET /collections.
    #[serde(default)]
    #[param(inline, example = json!(["almuallaqat"]))]
    collection: TermFilter,
    /// A language from GET /locales, for the titles and names in that language. Arabic when left out, `ar`, or a language that GET /locales does not list. The `Content-Language` header names the language returned.
    #[param(inline, example = "en")]
    locale: Option<LocaleParam>,
}

#[utoipa::path(
    get,
    path = "/poems",
    tag = "poems",
    operation_id = "poems.list",
    description = "A page of 30 poems in catalog order, oldest entries first, holding primary readings only (a poem's alternate readings are listed on the poem). Pass the page's `nextCursor` or `previousCursor` as `cursor` for the page after or before it, with the same filters. Filter by poet, era, theme, meter, rhyme, and collection: values of one filter combine with OR and different filters with AND. A slug that matches nothing gives an empty page rather than an error.",
    params(PoemsParams),
    responses(
        (status = 200, description = "A page of poems, with the cursors of the pages around it.", body = PageResponse<PoemListItem>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<PoemsParams>,
) -> Result<Response, AppError> {
    let served = served(&state, params.locale.as_ref()).await?;
    let cursor = params.cursor.map(PageCursor::into_inner);
    let filters = PoemFilters {
        poets: params.poet.into_slugs(),
        eras: params.era.into_slugs(),
        themes: params.theme.into_slugs(),
        meters: params.meter.into_slugs(),
        rhymes: params.rhyme.into_slugs(),
        collections: params.collection.into_slugs(),
        ..PoemFilters::default()
    };
    let (mut poems, total) = state
        .poems
        .list(&filters, cursor.as_ref(), POEMS_PER_PAGE)
        .await?;
    if let Some(locale) = served.locale() {
        poems.items =
            translations::service::summaries(state.translations.as_ref(), locale, poems.items)
                .await?;
    }
    crate::observability::logging::record_results(u64::try_from(total).unwrap_or(0));
    Ok(with_language(
        &served,
        Json(PageResponse::new(
            poems,
            total.cast_unsigned(),
            PoemListItem::from,
        )),
    ))
}

#[utoipa::path(
    get,
    path = "/poems/slugs",
    tag = "poems",
    operation_id = "poems.listSlugs",
    description = "The slug of every primary poem, 45,000 a page in catalog order, oldest entries first, for sitemaps and incremental crawling. A new poem joins the last page, so a crawler that kept the last `nextCursor` it saw (or the last page's `previousCursor`) only reads what came after.",
    params(SlugPageParams),
    responses(
        (status = 200, description = "A page of poem slugs.", body = PageResponse<FourLetterSlug>),
        ListErrors,
    ),
)]
pub(crate) async fn list_slugs(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<SlugPageParams>,
) -> Result<Json<PageResponse<String>>, AppError> {
    let cursor = params.cursor.map(PageCursor::into_inner);
    let (slugs, total) = tokio::try_join!(
        state
            .poems
            .list_slugs(cursor.as_ref(), SITEMAP_POEMS_PER_SHARD),
        state.poems.count()
    )?;
    crate::observability::logging::record_results(
        u64::try_from(slugs.items.len()).unwrap_or(u64::MAX),
    );
    Ok(Json(PageResponse::new(
        slugs,
        total.cast_unsigned(),
        |slug| slug,
    )))
}

#[utoipa::path(
    get,
    path = "/poems/count",
    tag = "poems",
    operation_id = "poems.count",
    description = "The number of poems in the catalog, counting primary readings only: the same poems `GET /poems` pages through with no filter.",
    responses(
        (status = 200, description = "The total poem count.", body = ItemResponse<TotalCount>),
        ListErrors,
    ),
)]
pub(crate) async fn count(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ItemResponse<TotalCount>>, AppError> {
    let total_count = state.poems.count().await?;
    crate::observability::logging::record_results(u64::try_from(total_count).unwrap_or(0));
    Ok(Json(ItemResponse {
        data: TotalCount { total_count },
    }))
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct FacetsParams {
    /// The poet whose poems are counted. A single `slug` from GET /poets.
    #[param(inline, example = "PAKT")]
    poet: FourLetterSlug,
    /// Narrow the rhyme and theme counts to poems of these meters. Repeatable. Values are `slug` from GET /meters.
    #[serde(default)]
    #[param(inline, example = json!(["altawil"]))]
    meter: TermFilter,
    /// Narrow the meter and theme counts to poems of these rhymes. Repeatable. Values are `slug` from GET /rhymes.
    #[serde(default)]
    #[param(inline, example = json!(["meem"]))]
    rhyme: TermFilter,
    /// Narrow the meter and rhyme counts to poems of these themes. Repeatable. Values are `slug` from GET /themes.
    #[serde(default)]
    #[param(inline, example = json!(["alhikma"]))]
    theme: TermFilter,
    /// A language from GET /locales, for the names in that language. Arabic when left out, `ar`, or a language that GET /locales does not list. The `Content-Language` header names the language returned.
    #[param(inline, example = "en")]
    locale: Option<LocaleParam>,
}

#[utoipa::path(
    get,
    path = "/poems/facets",
    tag = "poems",
    operation_id = "poems.facets",
    description = "The meters, rhymes, and themes of one poet's poems, each with a poem count, for building filters over `GET /poems?poet=`. Narrow with the same `meter`, `rhyme`, and `theme` params as `GET /poems`: each list is counted under the other two filters but not its own, so it keeps every value that can still be added, and a selected value stays listed even at a count of zero. Values with no matching poem are left out. Lists are ordered by poem count descending, then by name.",
    params(FacetsParams),
    responses(
        (status = 200, description = "The poet's meters, rhymes, and themes with poem counts under the given filters.", body = ItemResponse<Facets>),
        LookupErrors,
    ),
)]
pub(crate) async fn facet_counts(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<FacetsParams>,
) -> Result<Response, AppError> {
    let served = served(&state, params.locale.as_ref()).await?;
    let poet = params.poet.into_inner();
    tracing::Span::current().record("poet_id", poet.as_str());
    let filters = PoemFilters {
        poets: vec![poet],
        meters: params.meter.into_slugs(),
        rhymes: params.rhyme.into_slugs(),
        themes: params.theme.into_slugs(),
        ..PoemFilters::default()
    };
    let mut facets = poems::service::facets(state.poems.as_ref(), &filters).await?;
    if let Some(locale) = served.locale() {
        facets =
            translations::service::translate_facets(state.translations.as_ref(), locale, facets)
                .await?;
    }
    Ok(with_language(&served, Json(ItemResponse { data: facets })))
}

#[utoipa::path(
    get,
    path = "/poems/{slug}",
    tag = "poems",
    operation_id = "poems.get",
    description = "A poem by slug: its full verse text, its classification, its neighbors in the poet's list, its alternate readings, and up to 10 related poems. An alternate reading has its own slug and names its primary in `recensionOf`. A slug that was merged into another poem answers 301 to the surviving poem.",
    params(
        ("slug" = String, Path, description = "The poem's `slug`, from a list or search response.", pattern = "^[a-zA-Z]{4}$", example = "gnNg"),
        LocaleParams,
    ),
    responses(
        (status = 200, description = "The requested poem.", body = ItemResponse<PoemDetail>),
        (status = 301, description = "The slug belongs to a poem merged into another; `Location` names the surviving poem, with the same `locale`.", headers(("Location" = String, description = "Path of the surviving poem"))),
        LookupErrors,
    ),
)]
pub(crate) async fn detail(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<LocaleParams>,
) -> Result<Response, AppError> {
    let slug = FourLetterSlug::parse(&raw).map_err(|reason| invalid_path_slug(&reason))?;
    let slug = slug.as_str();
    let Some(poem) = poems::service::get(state.poems.as_ref(), slug).await? else {
        let Some(survivor) = state.poems.alias_target(slug).await? else {
            return Err(AppError::NotFound(Resource::Poem));
        };
        tracing::Span::current().record("poem_id", slug);
        tracing::Span::current().record("alias_of", survivor.as_str());
        return Ok(permanent_redirect(
            &format!("{API_V1_PREFIX}/poems/{survivor}{}", params.query()),
            READ_CACHE_CONTROL,
        ));
    };
    let mut served = served(&state, params.locale.as_ref()).await?;
    tracing::Span::current().record("poem_id", slug);
    tracing::Span::current().record("poet_id", poem.poet.slug.as_str());
    tracing::Span::current().record("era_slug", poem.era.slug.as_str());
    tracing::Span::current().record("meter_slug", poem.meter.slug.as_str());
    tracing::Span::current().record("theme_slug", poem.theme.slug.as_str());
    let (poem, translation) = match served.locale() {
        Some(locale) => {
            translations::service::poem(state.translations.as_ref(), locale, poem).await?
        }
        None => (poem, None),
    };
    if translation.is_none() {
        served = Served::Arabic;
    }
    let mut data = PoemDetail::from(poem);
    data.translation = translation.map(Into::into);
    Ok(with_language(&served, Json(ItemResponse { data })))
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct RandomParams {
    /// What the body holds: `slug` (the default) or `lines`.
    #[param(example = "slug")]
    option: Option<RandomPoemOptionParam>,
}

#[utoipa::path(
    get,
    path = "/poems/random",
    tag = "poems",
    operation_id = "poems.random",
    description = "A random poem, as plain text that is never cached. By default, or with `option=slug`, the body is the poem's slug, for `GET /poems/{slug}`. With `option=lines` it is one verse of the poem, its two half-lines on two lines, then a blank line and the poet's name, at most 280 characters. A poet is picked at random first and then one of their poems, so every poet is equally likely. A poem is eligible when it is a primary reading by a named poet of the jahili, islami, umawi, or abbasi era, in the amudi form, at least four verses long, of a known meter, vocalized (at least 0.3 harakat for each letter), and has at least one stored row with two half-lines.",
    params(RandomParams),
    responses(
        (status = 200, description = "The slug, or with `option=lines` one verse and the poet's name.", content_type = "text/plain", body = String, example = "gnNg"),
        ListErrors,
    ),
)]
pub(crate) async fn random(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<RandomParams>,
) -> Result<Response, AppError> {
    let option = match params.option {
        None | Some(RandomPoemOptionParam::Slug) => RandomPoemOption::Slug,
        Some(RandomPoemOptionParam::Lines) => RandomPoemOption::Lines,
    };
    let roll: f64 = rand::rng().random();
    let body = poems::service::random(state.poems.as_ref(), &option, roll).await?;
    Ok((
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("text/plain; charset=UTF-8"),
            ),
            (
                header::CACHE_CONTROL,
                HeaderValue::from_static(NO_STORE_CACHE_CONTROL),
            ),
        ],
        body,
    )
        .into_response())
}

pub fn uncached_router() -> Router<AppState> {
    Router::new().route("/poems/random", get(random))
}
