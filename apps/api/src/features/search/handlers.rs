use axum::Json;
use axum::extract::State;
use axum::response::Response;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::features::poems::types::PoemFilters;
use crate::features::poets::types::PoetSearchResult;
use crate::features::search::service::{SEARCH_POEMS_PER_PAGE, SEARCH_POETS_PER_PAGE};
use crate::features::search::types::{
    PoemSearchParams, PoemSearchResult, PoetSearchParams, SearchSection,
};
use crate::features::site::openapi::ListErrors;
use crate::features::translations;
use crate::features::translations::handlers::resolve_response_locale;
use crate::features::translations::types::Locale;
use crate::http::error::{AppError, ProblemDetails};
use crate::http::extract::{PoetFilter, SafeQuery, SearchQuery, TermFilter};
use crate::http::pagination::OffsetCursor;
use crate::http::response::{PageResponse, with_content_language};
use crate::state::AppState;

#[derive(Serialize, ToSchema)]
#[schema(
    description = "The query as searched and the requested sections: `poems` is present when `sections` includes poems, `poets` when it includes poets."
)]
pub(crate) struct SearchResponse {
    /// The query as searched: Unicode NFKC, whitespace collapsed and trimmed. Empty when browsing.
    #[schema(example = "أمن أم أوفى")]
    query: String,
    /// The poems section. Left out unless `sections` includes poems.
    poems: Option<PageResponse<PoemSearchResult>>,
    /// The poets section. Left out unless `sections` includes poets.
    poets: Option<PageResponse<PoetSearchResult>>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct SearchParams {
    /// Search query, up to 100 characters. In Arabic, or also in English when `locale=en`. It is normalized (Unicode NFKC, whitespace collapsed and trimmed) and echoed back as `query`. A query of three words or more puts poems holding the words as a phrase above every other result, the oldest classical era first. When empty, the sections are browsed (see above).
    #[param(inline, example = "أمن أم أوفى")]
    query: Option<SearchQuery>,
    /// Sections to include: `poems`, `poets`, or both, which is the default. Repeat it to send both. Send `sections=poems` alone to use any poem-only filter.
    #[param(example = json!(["poems"]))]
    sections: Option<Vec<SearchSection>>,
    /// The `nextCursor` or `previousCursor` value of the poems section, 20 results a page, with the same query and filters. Leave it out for the first page. Paging stops after 10,000 results.
    #[param(inline, example = "eyJvZmZzZXQiOjIwfQ")]
    poems_cursor: Option<OffsetCursor<{ SEARCH_POEMS_PER_PAGE }>>,
    /// The `nextCursor` or `previousCursor` value of the poets section, 20 results a page, with the same query and filters. Leave it out for the first page. Paging stops after 10,000 results.
    #[param(inline, example = "eyJvZmZzZXQiOjIwfQ")]
    poets_cursor: Option<OffsetCursor<{ SEARCH_POETS_PER_PAGE }>>,
    /// Narrow the poems section to these poets. The poets section ignores it. Repeatable. Values are `slug` from GET /poets.
    #[serde(default)]
    #[param(inline, example = json!(["PAKT"]))]
    poet: PoetFilter,
    /// Narrow both sections to these eras. Repeatable. Values are `slug` from GET /eras.
    #[serde(default)]
    #[param(inline, example = json!(["jahili"]))]
    era: TermFilter,
    /// Narrow the poems section to these meters. Poems only: needs `sections=poems`. Repeatable. Values are `slug` from GET /meters.
    #[serde(default)]
    #[param(inline, example = json!(["altawil"]))]
    meter: TermFilter,
    /// Narrow the poems section to these rhymes. Poems only: needs `sections=poems`. Repeatable. Values are `slug` from GET /rhymes.
    #[serde(default)]
    #[param(inline, example = json!(["meem"]))]
    rhyme: TermFilter,
    /// Narrow the poems section to these themes. Poems only: needs `sections=poems`. Repeatable. Values are `slug` from GET /themes.
    #[serde(default)]
    #[param(inline, example = json!(["alhikma"]))]
    theme: TermFilter,
    /// Narrow the poems section to these poem types (amudi, hurr, and the rest). Poems only: needs `sections=poems`. Repeatable. Values are `slug` from GET /poem-types.
    #[serde(default)]
    #[param(inline, example = json!(["amudi"]))]
    poem_type: TermFilter,
    /// Narrow the poems section to these collections. Poems only: needs `sections=poems`. Repeatable. Values are `slug` from GET /collections.
    #[serde(default)]
    #[param(inline, example = json!(["almuallaqat"]))]
    collection: TermFilter,
    /// When true, match the literal phrase only (poem title or text, and poet name or nickname), with no stemming, fuzzy, or autocomplete expansion (Arabic letter normalization still applies, except that a standalone hamza in a poem phrase must match as typed). Applies to both sections.
    #[param(example = false)]
    exact: Option<bool>,
    /// A locale from GET /locales. With `en`, `query` also searches the English titles, verses, and poet names, and the results carry their English names, with English snippets when the English text matched. Arabic when left out, `ar`, or a locale that GET /locales does not list. The `Content-Language` header names the locale returned.
    #[param(inline, example = "en")]
    locale: Option<Locale>,
}

#[utoipa::path(
    get,
    path = "/search",
    tag = "search",
    operation_id = "search.search",
    summary = "Search poems and poets",
    description = "Full-text search over poems and poets, in two sections paged on their own. Poems match by title and verse text, poets by name and nickname. Without `query` the sections are browsed instead: poems newest first, with the classical eras first unless an era is chosen, and poets newest first, all narrowed by the filters. A poem found in several variants appears once, as its best-matching variant. Each section's `totalCount` stops at 10,000, so 10,000 means 10,000 or more, and the poems total counts poems, not variants. `relevance` is the raw search score, comparable only within one section. Repeat a filter to match any of its values. The meter, rhyme, theme, poem type, and collection filters apply to poems only and need `sections=poems`: with the default `sections`, which includes poets, a request using them is refused with 400.",
    params(SearchParams),
    responses(
        (status = 200, description = "The normalized query and the requested sections, each with its own results and cursors.", body = SearchResponse),
        ListErrors,
    ),
)]
pub(crate) async fn search(
    State(state): State<AppState>,
    SafeQuery(params): SafeQuery<SearchParams>,
) -> Result<Response, AppError> {
    let response_locale = resolve_response_locale(&state, params.locale.as_ref()).await?;
    let locale = response_locale.locale().map(str::to_string);
    let query = params
        .query
        .map(|query| query.as_str().to_owned())
        .unwrap_or_default();
    let (has_poems_section, has_poets_section) =
        params.sections.as_deref().map_or((true, true), |sections| {
            (
                sections.contains(&SearchSection::Poems),
                sections.contains(&SearchSection::Poets),
            )
        });
    let poems_offset = params.poems_cursor.map_or(0, OffsetCursor::offset);
    let poets_offset = params.poets_cursor.map_or(0, OffsetCursor::offset);
    let is_exact = params.exact == Some(true);

    let poem_only = [
        ("meter", params.meter.is_empty()),
        ("rhyme", params.rhyme.is_empty()),
        ("theme", params.theme.is_empty()),
        ("poemType", params.poem_type.is_empty()),
        ("collection", params.collection.is_empty()),
    ];
    if has_poets_section && let Some((name, _)) = poem_only.iter().find(|(_, empty)| !empty) {
        return Err(ProblemDetails::bad_request(&format!(
            "Invalid query parameter `{name}`: filters poems only, send `sections=poems`"
        ))
        .into());
    }

    let eras = params.era.into_slugs();
    let poem_params = PoemSearchParams {
        query: query.clone(),
        offset: poems_offset,
        page_size: SEARCH_POEMS_PER_PAGE,
        filters: PoemFilters {
            poets: params.poet.into_slugs(),
            eras: eras.clone(),
            meters: params.meter.into_slugs(),
            themes: params.theme.into_slugs(),
            rhymes: params.rhyme.into_slugs(),
            poem_types: params.poem_type.into_slugs(),
            collections: params.collection.into_slugs(),
        },
        is_exact,
        locale: locale.clone(),
    };
    let poet_params = PoetSearchParams {
        query: query.clone(),
        offset: poets_offset,
        page_size: SEARCH_POETS_PER_PAGE,
        eras,
        is_exact,
        locale,
    };
    let poems = async {
        if !has_poems_section {
            return Ok(None);
        }
        state.search.search_poems(&poem_params).await.map(Some)
    };
    let poets = async {
        if !has_poets_section {
            return Ok(None);
        }
        state.search.search_poets(&poet_params).await.map(Some)
    };
    let (mut poems, mut poets) = tokio::try_join!(poems, poets)?;
    if let Some(locale) = response_locale.locale() {
        let (poem_results, poet_results) = translations::service::translate_search_results(
            state.translations.as_ref(),
            locale,
            poems
                .as_mut()
                .map(|poems| std::mem::take(&mut poems.results))
                .unwrap_or_default(),
            poets
                .as_mut()
                .map(|poets| std::mem::take(&mut poets.results))
                .unwrap_or_default(),
        )
        .await?;
        if let Some(poems) = poems.as_mut() {
            poems.results = poem_results;
        }
        if let Some(poets) = poets.as_mut() {
            poets.results = poet_results;
        }
    }

    if !query.is_empty() {
        tracing::Span::current().record("query", query.as_str());
    }
    tracing::Span::current().record(
        "poem_count",
        poems.as_ref().map_or(0, |poems| {
            u64::try_from(poems.results.len()).unwrap_or(u64::MAX)
        }),
    );
    tracing::Span::current().record(
        "poet_count",
        poets.as_ref().map_or(0, |poets| {
            u64::try_from(poets.results.len()).unwrap_or(u64::MAX)
        }),
    );
    let total_count = u64::from(poems.as_ref().map_or(0, |poems| poems.total_count))
        .saturating_add(u64::from(
            poets.as_ref().map_or(0, |poets| poets.total_count),
        ));
    crate::observability::logging::record_result_count(total_count);
    Ok(with_content_language(
        response_locale.code(),
        Json(SearchResponse {
            query,
            poems: poems.map(|poems| {
                PageResponse::at_offset(
                    poems.results,
                    poems.total_count,
                    poems_offset,
                    SEARCH_POEMS_PER_PAGE,
                )
            }),
            poets: poets.map(|poets| {
                PageResponse::at_offset(
                    poets.results,
                    poets.total_count,
                    poets_offset,
                    SEARCH_POETS_PER_PAGE,
                )
            }),
        }),
    ))
}
