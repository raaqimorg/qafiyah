use axum::Json;
use axum::extract::State;
use serde::Deserialize;
use utoipa::ToSchema;

use crate::constants::{
    FEELING_VERSES_PER_PAGE, POEMS_PER_PAGE, SITEMAP_POEMS_PER_SHARD, WORD_ENDING_WORDS_PER_PAGE,
};
use crate::contract::translations::{
    GlossedWordItem, TranslatedEndingDetail, TranslatedEndingItem, TranslatedFeelingItem,
    TranslatedPoemDetail, TranslatedPoemListItem, TranslatedPoetDetail, TranslatedPoetListItem,
    TranslatedSlugEntry, TranslatedTermItem, TranslatedVerseItem, TranslationAlternates,
    TranslationLocale,
};
use crate::domain::translations::{
    PageKind, PoemFilter, TermKind, TranslatedEnding, TranslatedFeeling, is_locale_code,
};
use crate::domain::word_endings::shorter_endings;
use crate::envelope::{ItemEnvelope, ListEnvelope, PageEnvelope};
use crate::error::{AppError, Resource, RouteProblem};
use crate::extract::{SafePath, SafeQuery, invalid_path_slug};
use crate::openapi::{ListErrors, LookupErrors};
use crate::params::{FourLetterSlug, IdCursor, NoParams, PageCursor, TransliteratedSlug};
use crate::state::AppState;

const NOT_A_LOCALE: &str =
    "must be a lowercase language code such as `en` or `pt-br`, other than `ar`";

#[derive(Clone, Copy, Deserialize, ToSchema)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum PageKindParam {
    Poems,
    Poets,
    Meters,
    Rhymes,
    Themes,
    Collections,
    Feelings,
    Words,
}

#[derive(Clone, Copy, Deserialize, ToSchema)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum TermKindParam {
    Eras,
    Meters,
    Rhymes,
    Themes,
    Collections,
    PoemTypes,
}

impl From<PageKindParam> for PageKind {
    fn from(kind: PageKindParam) -> Self {
        match kind {
            PageKindParam::Poems => PageKind::Poems,
            PageKindParam::Poets => PageKind::Poets,
            PageKindParam::Meters => PageKind::Meters,
            PageKindParam::Rhymes => PageKind::Rhymes,
            PageKindParam::Themes => PageKind::Themes,
            PageKindParam::Collections => PageKind::Collections,
            PageKindParam::Feelings => PageKind::Feelings,
            PageKindParam::Words => PageKind::Words,
        }
    }
}

impl From<TermKindParam> for TermKind {
    fn from(kind: TermKindParam) -> Self {
        match kind {
            TermKindParam::Eras => TermKind::Eras,
            TermKindParam::Meters => TermKind::Meters,
            TermKindParam::Rhymes => TermKind::Rhymes,
            TermKindParam::Themes => TermKind::Themes,
            TermKindParam::Collections => TermKind::Collections,
            TermKindParam::PoemTypes => TermKind::PoemTypes,
        }
    }
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct TranslatedPoemsParams {
    /// The `next` or `prev` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    cursor: Option<IdCursor>,
    /// Narrow to one poet, by the poet's `slug`.
    #[param(inline, example = "PAKT")]
    poet: Option<FourLetterSlug>,
    /// Narrow to one meter, by the meter's `slug`.
    #[param(inline, example = "altawil")]
    meter: Option<TransliteratedSlug>,
    /// Narrow to one rhyme, by the rhyme's `slug`.
    #[param(inline, example = "meem")]
    rhyme: Option<TransliteratedSlug>,
    /// Narrow to one theme, by the theme's `slug`.
    #[param(inline, example = "alhikma")]
    theme: Option<TransliteratedSlug>,
    /// Narrow to one collection, by the collection's `slug`.
    #[param(inline, example = "almuallaqat")]
    collection: Option<TransliteratedSlug>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct TranslatedPoetsParams {
    /// The `next` or `prev` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    cursor: Option<IdCursor>,
    /// Narrow to the poets of one era, by the era's `slug`.
    #[param(inline, example = "jahili")]
    era: Option<TransliteratedSlug>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct CursorParams {
    /// The `next` or `prev` value of a page of this list. Leave it out for the first page.
    #[param(inline, example = "eyJhZnRlciI6MX0")]
    cursor: Option<IdCursor>,
}

fn locale(raw: &str) -> Result<String, AppError> {
    if is_locale_code(raw) {
        tracing::Span::current().record("locale", raw);
        Ok(raw.to_string())
    } else {
        Err(
            RouteProblem::bad_request(&format!("Invalid path parameter `locale`: {NOT_A_LOCALE}"))
                .into(),
        )
    }
}

fn four_letters(raw: &str) -> Result<String, AppError> {
    FourLetterSlug::parse(raw)
        .map(FourLetterSlug::into_inner)
        .map_err(|reason| invalid_path_slug(&reason))
}

fn transliterated(raw: &str) -> Result<String, AppError> {
    TransliteratedSlug::parse(raw)
        .map(TransliteratedSlug::into_inner)
        .map_err(|reason| invalid_path_slug(&reason))
}

fn count(items: usize) -> u64 {
    u64::try_from(items).unwrap_or(u64::MAX)
}

fn ending_items(endings: Vec<TranslatedEnding>) -> Vec<TranslatedEndingItem> {
    endings
        .into_iter()
        .map(TranslatedEndingItem::from)
        .collect()
}

async fn find_feeling(
    state: &AppState,
    locale: &str,
    raw: &str,
) -> Result<TranslatedFeeling, AppError> {
    let slug = transliterated(raw)?;
    tracing::Span::current().record("feeling", slug.as_str());
    state
        .translations
        .feelings(locale)
        .await?
        .into_iter()
        .find(|feeling| feeling.slug == slug)
        .ok_or(AppError::NotFound(Resource::Feeling))
}

async fn find_ending(
    state: &AppState,
    locale: &str,
    raw: &str,
) -> Result<(TranslatedEnding, Vec<TranslatedEnding>), AppError> {
    let slug = four_letters(raw)?;
    tracing::Span::current().record("word_ending", slug.as_str());
    let all = state.translations.endings(locale).await?;
    let ending = all
        .iter()
        .find(|ending| ending.slug == slug)
        .cloned()
        .ok_or(AppError::NotFound(Resource::WordEnding))?;
    Ok((ending, all))
}

#[utoipa::path(
    get,
    path = "/translations",
    tag = "translations",
    operation_id = "translations.list",
    description = "The languages, other than Arabic, that have translated pages, with how many pages of each kind exist in each. Empty until the first translation is added.",
    responses(
        (status = 200, description = "Every language with translated pages.", body = ListEnvelope<TranslationLocale>),
        ListErrors,
    ),
)]
pub(crate) async fn list(
    State(state): State<AppState>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<TranslationLocale>>, AppError> {
    let rows: Vec<TranslationLocale> = state
        .translations
        .counts()
        .await?
        .into_iter()
        .map(TranslationLocale::from)
        .collect();
    crate::log::record_results(count(rows.len()));
    Ok(Json(ListEnvelope { data: rows }))
}

#[utoipa::path(
    get,
    path = "/translations/alternates/{kind}/{slug}",
    tag = "translations",
    operation_id = "translations.alternates",
    description = "The languages in which an Arabic page also has a translated page.",
    params(
        ("kind" = inline(PageKindParam), Path, description = "The kind of page."),
        ("slug" = String, Path, description = "The `slug` of the Arabic page.", example = "PAKT"),
    ),
    responses(
        (status = 200, description = "The languages of the page's translations.", body = ItemEnvelope<TranslationAlternates>),
        LookupErrors,
    ),
)]
pub(crate) async fn alternates(
    State(state): State<AppState>,
    SafePath((kind, raw)): SafePath<(PageKindParam, String)>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ItemEnvelope<TranslationAlternates>>, AppError> {
    let kind = PageKind::from(kind);
    let (slug, resource) = match kind {
        PageKind::Poems => (four_letters(&raw)?, Resource::Poem),
        PageKind::Poets => (four_letters(&raw)?, Resource::Poet),
        PageKind::Words => (four_letters(&raw)?, Resource::WordEnding),
        PageKind::Meters => (transliterated(&raw)?, Resource::Meter),
        PageKind::Rhymes => (transliterated(&raw)?, Resource::Rhyme),
        PageKind::Themes => (transliterated(&raw)?, Resource::Theme),
        PageKind::Collections => (transliterated(&raw)?, Resource::Collection),
        PageKind::Feelings => (transliterated(&raw)?, Resource::Feeling),
    };
    let locales = state
        .translations
        .alternates(kind, &slug)
        .await?
        .ok_or(AppError::NotFound(resource))?;
    Ok(Json(ItemEnvelope {
        data: TranslationAlternates { locales },
    }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/poems",
    tag = "translations",
    operation_id = "translations.poems",
    description = "A page of 30 translated poems in one language, in catalog order. A poem is listed when it has a translated title and verses and its poet has a translated name.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        TranslatedPoemsParams,
    ),
    responses(
        (status = 200, description = "A page of translated poems.", body = PageEnvelope<TranslatedPoemListItem>),
        ListErrors,
    ),
)]
pub(crate) async fn poems(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<TranslatedPoemsParams>,
) -> Result<Json<PageEnvelope<TranslatedPoemListItem>>, AppError> {
    let locale = locale(&raw)?;
    let filter = PoemFilter {
        poet: params.poet.map(FourLetterSlug::into_inner),
        meter: params.meter.map(TransliteratedSlug::into_inner),
        rhyme: params.rhyme.map(TransliteratedSlug::into_inner),
        theme: params.theme.map(TransliteratedSlug::into_inner),
        collection: params.collection.map(TransliteratedSlug::into_inner),
    };
    let cursor = params.cursor.map(PageCursor::into_inner);
    let (page, total) = state
        .translations
        .poems(&locale, &filter, cursor.as_ref(), POEMS_PER_PAGE)
        .await?;
    crate::log::record_results(u64::from(total));
    Ok(Json(PageEnvelope::new(
        page,
        total,
        TranslatedPoemListItem::from,
    )))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/poems/slugs",
    tag = "translations",
    operation_id = "translations.poemSlugs",
    description = "The slug of every translated poem in one language, 45,000 a page in catalog order, with the languages each one has, for sitemaps.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        CursorParams,
    ),
    responses(
        (status = 200, description = "A page of translated poem slugs.", body = PageEnvelope<TranslatedSlugEntry>),
        ListErrors,
    ),
)]
pub(crate) async fn poem_slugs(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<CursorParams>,
) -> Result<Json<PageEnvelope<TranslatedSlugEntry>>, AppError> {
    let locale = locale(&raw)?;
    let cursor = params.cursor.map(PageCursor::into_inner);
    let (page, total) = state
        .translations
        .poem_slugs(&locale, cursor.as_ref(), SITEMAP_POEMS_PER_SHARD)
        .await?;
    crate::log::record_results(u64::from(total));
    Ok(Json(PageEnvelope::new(
        page,
        total,
        TranslatedSlugEntry::from,
    )))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/poems/{slug}",
    tag = "translations",
    operation_id = "translations.poem",
    description = "A translated poem by its Arabic slug, with its translated verses, labels, and the Arabic original's title. Not found when the poem has no page in the language.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        ("slug" = String, Path, description = "The Arabic poem's `slug`.", pattern = "^[a-zA-Z]{4}$", example = "abcd"),
    ),
    responses(
        (status = 200, description = "The translated poem.", body = ItemEnvelope<TranslatedPoemDetail>),
        LookupErrors,
    ),
)]
pub(crate) async fn poem(
    State(state): State<AppState>,
    SafePath((raw_locale, raw)): SafePath<(String, String)>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ItemEnvelope<TranslatedPoemDetail>>, AppError> {
    let locale = locale(&raw_locale)?;
    let slug = four_letters(&raw)?;
    tracing::Span::current().record("poem_id", slug.as_str());
    let poem = state
        .translations
        .poem(&locale, &slug)
        .await?
        .ok_or(AppError::NotFound(Resource::Poem))?;
    Ok(Json(ItemEnvelope {
        data: TranslatedPoemDetail::new(locale, poem),
    }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/poets",
    tag = "translations",
    operation_id = "translations.poets",
    description = "A page of 30 translated poets in one language, in catalog order. A poet is listed when the poet has a translated name and either a translated biography or a translated poem.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        TranslatedPoetsParams,
    ),
    responses(
        (status = 200, description = "A page of translated poets.", body = PageEnvelope<TranslatedPoetListItem>),
        ListErrors,
    ),
)]
pub(crate) async fn poets(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    SafeQuery(params): SafeQuery<TranslatedPoetsParams>,
) -> Result<Json<PageEnvelope<TranslatedPoetListItem>>, AppError> {
    let locale = locale(&raw)?;
    let era = params.era.map(TransliteratedSlug::into_inner);
    let cursor = params.cursor.map(PageCursor::into_inner);
    let (page, total) = state
        .translations
        .poets(&locale, era.as_deref(), cursor.as_ref(), POEMS_PER_PAGE)
        .await?;
    crate::log::record_results(u64::from(total));
    Ok(Json(PageEnvelope::new(
        page,
        total,
        TranslatedPoetListItem::from,
    )))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/poets/slugs",
    tag = "translations",
    operation_id = "translations.poetSlugs",
    description = "The slug of every translated poet in one language, with the languages each one has, for sitemaps.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
    ),
    responses(
        (status = 200, description = "Every translated poet slug.", body = ListEnvelope<TranslatedSlugEntry>),
        ListErrors,
    ),
)]
pub(crate) async fn poet_slugs(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<TranslatedSlugEntry>>, AppError> {
    let locale = locale(&raw)?;
    let rows: Vec<TranslatedSlugEntry> = state
        .translations
        .poet_slugs(&locale)
        .await?
        .into_iter()
        .map(TranslatedSlugEntry::from)
        .collect();
    crate::log::record_results(count(rows.len()));
    Ok(Json(ListEnvelope { data: rows }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/poets/{slug}",
    tag = "translations",
    operation_id = "translations.poet",
    description = "A translated poet by the Arabic slug. Not found when the poet has no page in the language.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        ("slug" = String, Path, description = "The Arabic poet's `slug`.", pattern = "^[a-zA-Z]{4}$", example = "PAKT"),
    ),
    responses(
        (status = 200, description = "The translated poet.", body = ItemEnvelope<TranslatedPoetDetail>),
        LookupErrors,
    ),
)]
pub(crate) async fn poet(
    State(state): State<AppState>,
    SafePath((raw_locale, raw)): SafePath<(String, String)>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ItemEnvelope<TranslatedPoetDetail>>, AppError> {
    let locale = locale(&raw_locale)?;
    let slug = four_letters(&raw)?;
    tracing::Span::current().record("poet_id", slug.as_str());
    let poet = state
        .translations
        .poet(&locale, &slug)
        .await?
        .ok_or(AppError::NotFound(Resource::Poet))?;
    Ok(Json(ItemEnvelope {
        data: TranslatedPoetDetail::new(locale, poet),
    }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/terms/{kind}",
    tag = "translations",
    operation_id = "translations.terms",
    description = "The translated terms of one kind in one language. A term is listed when it has a translated name and at least one translated poem.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        ("kind" = inline(TermKindParam), Path, description = "The kind of term."),
    ),
    responses(
        (status = 200, description = "Every translated term of the kind.", body = ListEnvelope<TranslatedTermItem>),
        ListErrors,
    ),
)]
pub(crate) async fn terms(
    State(state): State<AppState>,
    SafePath((raw, kind)): SafePath<(String, TermKindParam)>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<TranslatedTermItem>>, AppError> {
    let locale = locale(&raw)?;
    let rows: Vec<TranslatedTermItem> = state
        .translations
        .terms(&locale, kind.into())
        .await?
        .into_iter()
        .map(TranslatedTermItem::from)
        .collect();
    crate::log::record_results(count(rows.len()));
    Ok(Json(ListEnvelope { data: rows }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/terms/{kind}/{slug}",
    tag = "translations",
    operation_id = "translations.term",
    description = "A translated term by the Arabic slug. Not found when the term has no page in the language.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        ("kind" = inline(TermKindParam), Path, description = "The kind of term."),
        ("slug" = String, Path, description = "The Arabic term's `slug`.", pattern = "^[a-z][a-z-]*$", example = "altawil"),
    ),
    responses(
        (status = 200, description = "The translated term.", body = ItemEnvelope<TranslatedTermItem>),
        LookupErrors,
    ),
)]
pub(crate) async fn term(
    State(state): State<AppState>,
    SafePath((raw_locale, kind, raw)): SafePath<(String, TermKindParam, String)>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ItemEnvelope<TranslatedTermItem>>, AppError> {
    let locale = locale(&raw_locale)?;
    let slug = transliterated(&raw)?;
    let kind = TermKind::from(kind);
    let resource = match kind {
        TermKind::Eras => Resource::Era,
        TermKind::Meters => Resource::Meter,
        TermKind::Rhymes => Resource::Rhyme,
        TermKind::Themes => Resource::Theme,
        TermKind::Collections => Resource::Collection,
        TermKind::PoemTypes => Resource::PoemType,
    };
    let term = state
        .translations
        .terms(&locale, kind)
        .await?
        .into_iter()
        .find(|term| term.slug == slug)
        .ok_or(AppError::NotFound(resource))?;
    Ok(Json(ItemEnvelope {
        data: TranslatedTermItem::from(term),
    }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/feelings",
    tag = "translations",
    operation_id = "translations.feelings",
    description = "The translated feelings in one language, in tree order. A feeling is listed when it has a translated name and at least one translated verse in its branch.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
    ),
    responses(
        (status = 200, description = "Every translated feeling.", body = ListEnvelope<TranslatedFeelingItem>),
        ListErrors,
    ),
)]
pub(crate) async fn feelings(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<TranslatedFeelingItem>>, AppError> {
    let locale = locale(&raw)?;
    let rows: Vec<TranslatedFeelingItem> = state
        .translations
        .feelings(&locale)
        .await?
        .into_iter()
        .map(TranslatedFeelingItem::from)
        .collect();
    crate::log::record_results(count(rows.len()));
    Ok(Json(ListEnvelope { data: rows }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/feelings/{slug}",
    tag = "translations",
    operation_id = "translations.feeling",
    description = "A translated feeling by the Arabic slug. Not found when the feeling has no page in the language.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        ("slug" = String, Path, description = "The Arabic feeling's `slug`.", pattern = "^[a-z][a-z-]*$", example = "alhuzn"),
    ),
    responses(
        (status = 200, description = "The translated feeling.", body = ItemEnvelope<TranslatedFeelingItem>),
        LookupErrors,
    ),
)]
pub(crate) async fn feeling(
    State(state): State<AppState>,
    SafePath((raw_locale, raw)): SafePath<(String, String)>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ItemEnvelope<TranslatedFeelingItem>>, AppError> {
    let locale = locale(&raw_locale)?;
    let feeling = find_feeling(&state, &locale, &raw).await?;
    Ok(Json(ItemEnvelope {
        data: TranslatedFeelingItem::from(feeling),
    }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/feelings/{slug}/verses",
    tag = "translations",
    operation_id = "translations.feelingVerses",
    description = "A page of 30 translated verses that express the feeling or a feeling below it, strongest first.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        ("slug" = String, Path, description = "The Arabic feeling's `slug`.", pattern = "^[a-z][a-z-]*$", example = "alhuzn"),
        CursorParams,
    ),
    responses(
        (status = 200, description = "A page of translated verses.", body = PageEnvelope<TranslatedVerseItem>),
        LookupErrors,
    ),
)]
pub(crate) async fn feeling_verses(
    State(state): State<AppState>,
    SafePath((raw_locale, raw)): SafePath<(String, String)>,
    SafeQuery(params): SafeQuery<CursorParams>,
) -> Result<Json<PageEnvelope<TranslatedVerseItem>>, AppError> {
    let locale = locale(&raw_locale)?;
    let feeling = find_feeling(&state, &locale, &raw).await?;
    let cursor = params.cursor.map(PageCursor::into_inner);
    let page = state
        .translations
        .feeling_verses(
            &locale,
            feeling.id,
            cursor.as_ref(),
            FEELING_VERSES_PER_PAGE,
        )
        .await?;
    crate::log::record_results(u64::from(feeling.verse_count));
    Ok(Json(PageEnvelope::new(
        page,
        feeling.verse_count,
        TranslatedVerseItem::from,
    )))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/words",
    tag = "translations",
    operation_id = "translations.words",
    description = "The translated one-letter word endings in one language, most words first.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
    ),
    responses(
        (status = 200, description = "Every translated one-letter ending.", body = ListEnvelope<TranslatedEndingItem>),
        ListErrors,
    ),
)]
pub(crate) async fn words(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<TranslatedEndingItem>>, AppError> {
    let locale = locale(&raw)?;
    let rows = ending_items(
        state
            .translations
            .endings(&locale)
            .await?
            .into_iter()
            .filter(|ending| ending.parent.is_none())
            .collect(),
    );
    crate::log::record_results(count(rows.len()));
    Ok(Json(ListEnvelope { data: rows }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/words/slugs",
    tag = "translations",
    operation_id = "translations.wordSlugs",
    description = "The slug of every translated word ending in one language, with the languages each one has, for sitemaps.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
    ),
    responses(
        (status = 200, description = "Every translated ending slug.", body = ListEnvelope<TranslatedSlugEntry>),
        ListErrors,
    ),
)]
pub(crate) async fn word_slugs(
    State(state): State<AppState>,
    SafePath(raw): SafePath<String>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ListEnvelope<TranslatedSlugEntry>>, AppError> {
    let locale = locale(&raw)?;
    let mut rows: Vec<TranslatedSlugEntry> = state
        .translations
        .endings(&locale)
        .await?
        .into_iter()
        .map(|ending| TranslatedSlugEntry {
            slug: ending.slug,
            locales: ending.locales,
        })
        .collect();
    rows.sort_by(|a, b| a.slug.cmp(&b.slug));
    crate::log::record_results(count(rows.len()));
    Ok(Json(ListEnvelope { data: rows }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/words/{slug}",
    tag = "translations",
    operation_id = "translations.word",
    description = "A translated word ending by the Arabic slug, with the translated shorter and longer endings. Not found when the ending has no page in the language.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        ("slug" = String, Path, description = "The Arabic ending's `slug`.", pattern = "^[a-zA-Z]{4}$", example = "zHmY"),
    ),
    responses(
        (status = 200, description = "The translated ending.", body = ItemEnvelope<TranslatedEndingDetail>),
        LookupErrors,
    ),
)]
pub(crate) async fn word(
    State(state): State<AppState>,
    SafePath((raw_locale, raw)): SafePath<(String, String)>,
    _: SafeQuery<NoParams>,
) -> Result<Json<ItemEnvelope<TranslatedEndingDetail>>, AppError> {
    let locale = locale(&raw_locale)?;
    let (ending, all) = find_ending(&state, &locale, &raw).await?;
    let wanted = shorter_endings(&ending.ending);
    let mut shorter: Vec<TranslatedEnding> = all
        .iter()
        .filter(|other| wanted.contains(&other.ending))
        .cloned()
        .collect();
    shorter.sort_by_key(|other| other.ending.chars().count());
    let longer: Vec<TranslatedEnding> = all
        .into_iter()
        .filter(|other| other.parent.as_deref() == Some(ending.ending.as_str()))
        .collect();
    Ok(Json(ItemEnvelope {
        data: TranslatedEndingDetail {
            ending: TranslatedEndingItem::from(ending),
            shorter: ending_items(shorter),
            longer: ending_items(longer),
        },
    }))
}

#[utoipa::path(
    get,
    path = "/translations/{locale}/words/{slug}/words",
    tag = "translations",
    operation_id = "translations.wordWords",
    description = "A page of 100 Arabic words that end with the ending, in the same order as `GET /words/{slug}/words`, each with its meaning in the language when one exists.",
    params(
        ("locale" = String, Path, description = "The language code, any but `ar`.", pattern = "^[a-z]{2,3}(-[a-z0-9]{2,8})?$", example = "en"),
        ("slug" = String, Path, description = "The Arabic ending's `slug`.", pattern = "^[a-zA-Z]{4}$", example = "zHmY"),
        CursorParams,
    ),
    responses(
        (status = 200, description = "A page of words.", body = PageEnvelope<GlossedWordItem>),
        LookupErrors,
    ),
)]
pub(crate) async fn word_words(
    State(state): State<AppState>,
    SafePath((raw_locale, raw)): SafePath<(String, String)>,
    SafeQuery(params): SafeQuery<CursorParams>,
) -> Result<Json<PageEnvelope<GlossedWordItem>>, AppError> {
    let locale = locale(&raw_locale)?;
    let (ending, _) = find_ending(&state, &locale, &raw).await?;
    let cursor = params.cursor.map(PageCursor::into_inner);
    let page = state
        .translations
        .glossed_words(
            &locale,
            &ending.ending,
            cursor.as_ref(),
            WORD_ENDING_WORDS_PER_PAGE,
        )
        .await?;
    crate::log::record_results(u64::from(ending.words_count));
    Ok(Json(PageEnvelope::new(
        page,
        ending.words_count,
        GlossedWordItem::from,
    )))
}
