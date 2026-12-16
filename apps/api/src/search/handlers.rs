use axum::Json;
use axum::extract::State;
use axum::response::Response;
use qafiyah_search::ENGLISH;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::http::error::{AppError, ProblemDetails};
use crate::http::extract::{PoetFilter, SafeQuery, SearchText, TermFilter};
use crate::http::pagination::OffsetCursor;
use crate::http::response::PageResponse;
use crate::poems::types::PoemFilters;
use crate::search::service::{SEARCH_POEMS_PER_PAGE, SEARCH_POETS_PER_PAGE};
use crate::search::types::{
    ExactFlag, PoemResult, PoemSearchParams, PoetResult, PoetSearchParams, SearchTypeParam,
};
use crate::site::openapi::ListErrors;
use crate::state::AppState;
use crate::translations;
use crate::translations::handlers::{served, with_language};
use crate::translations::types::LocaleParam;

#[derive(Serialize, ToSchema)]
#[schema(
    description = "The query as searched and the requested sections: `poems` is present when `types` includes poems, `poets` when it includes poets."
)]
pub(crate) struct SearchResponse {
    /// The query as searched: Unicode NFKC, whitespace collapsed and trimmed. Empty when browsing.
    #[schema(example = "أمن أم أوفى")]
    q: String,
    /// The poems section. Left out unless `types` includes poems.
    poems: Option<PageResponse<PoemResult>>,
    /// The poets section. Left out unless `types` includes poets.
    poets: Option<PageResponse<PoetResult>>,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
#[into_params(parameter_in = Query)]
pub(crate) struct SearchParams {
    /// Search query, up to 100 characters. In Arabic, or also in English when `locale=en`. It is normalized (Unicode NFKC, whitespace collapsed and trimmed) and echoed back as `q`. A query of three words or more puts poems holding the words as a phrase above every other result, the oldest classical era first. When empty, the sections are browsed (see above).
    #[param(inline, example = "أمن أم أوفى")]
    q: Option<SearchText>,
    /// Sections to include: `poems`, `poets`, or both, which is the default. Repeat it to send both. Send `types=poems` alone to use any poem-only filter.
    #[param(example = json!(["poems"]))]
    types: Option<Vec<SearchTypeParam>>,
    /// The `nextCursor` or `previousCursor` value of the poems section, 20 results a page, with the same query and filters. Leave it out for the first page. Paging stops after 10,000 results.
    #[param(inline, example = "eyJvZmZzZXQiOjIwfQ")]
    poems_cursor: Option<OffsetCursor<{ SEARCH_POEMS_PER_PAGE }>>,
    /// The `nextCursor` or `previousCursor` value of the poets section, 20 results a page, with the same query and filters. Leave it out for the first page. Paging stops after 10,000 results.
    #[param(inline, example = "eyJvZmZzZXQiOjIwfQ")]
    poets_cursor: Option<OffsetCursor<{ SEARCH_POETS_PER_PAGE }>>,
    /// Narrow the poems section to these poets. The poets section ignores it. Repeatable. Values are `slug` from GET /poets.
    #[serde(default, alias = "poetSlugs")]
    #[param(inline, example = json!(["PAKT"]))]
    poet: PoetFilter,
    /// Narrow both sections to these eras. Repeatable. Values are `slug` from GET /eras.
    #[serde(default, alias = "eraSlugs")]
    #[param(inline, example = json!(["jahili"]))]
    era: TermFilter,
    /// Narrow the poems section to these meters. Poems only: needs `types=poems`. Repeatable. Values are `slug` from GET /meters.
    #[serde(default, alias = "meterSlugs")]
    #[param(inline, example = json!(["altawil"]))]
    meter: TermFilter,
    /// Narrow the poems section to these rhymes. Poems only: needs `types=poems`. Repeatable. Values are `slug` from GET /rhymes.
    #[serde(default, alias = "rhymeSlugs")]
    #[param(inline, example = json!(["meem"]))]
    rhyme: TermFilter,
    /// Narrow the poems section to these themes. Poems only: needs `types=poems`. Repeatable. Values are `slug` from GET /themes.
    #[serde(default, alias = "themeSlugs")]
    #[param(inline, example = json!(["alhikma"]))]
    theme: TermFilter,
    /// Narrow the poems section to these verse forms (amudi, hurr, and the rest). Poems only: needs `types=poems`. Repeatable. Values are `slug` from GET /poem-types.
    #[serde(default, alias = "poemTypeSlugs")]
    #[param(inline, example = json!(["amudi"]))]
    poem_type: TermFilter,
    /// Narrow the poems section to these collections. Poems only: needs `types=poems`. Repeatable. Values are `slug` from GET /collections.
    #[serde(default, alias = "collectionSlugs")]
    #[param(inline, example = json!(["almuallaqat"]))]
    collection: TermFilter,
    /// When true, match the literal phrase only (poem title or text, and poet name or nickname), with no stemming, fuzzy, or autocomplete expansion (Arabic letter normalization still applies, except that a standalone hamza in a poem phrase must match as typed). Applies to both result sets.
    #[param(example = "false")]
    exact: Option<ExactFlag>,
    /// A language from GET /locales. With `en`, `q` also searches the English titles, verses, and poet names, and the results carry their English names, with English snippets when the English text matched. Arabic when left out, `ar`, or a language that GET /locales does not list. The `Content-Language` header names the language returned.
    #[param(inline, example = "en")]
    locale: Option<LocaleParam>,
}

#[utoipa::path(
    get,
    path = "/search",
    tag = "search",
    operation_id = "search.search",
    description = "Full-text search over poems and poets, in two sections paged on their own. Poems match by title and verse text, poets by name and nickname. Without `q` the sections are browsed instead: poems newest first, with the classical eras first unless an era is chosen, and poets newest first, all narrowed by the filters. A poem found in several readings appears once, as its best-matching reading. Each section's `totalCount` stops at 10,000, so 10,000 means 10,000 or more, and the poems total counts poems, not readings. `relevance` is the raw search score, comparable only within one section. Repeat a filter to match any of its values. The meter, rhyme, theme, verse form, and collection filters apply to poems only and need `types=poems`: with the default `types`, which includes poets, a request using them is refused with 400.",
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
    let served = served(&state, params.locale.as_ref()).await?;
    let english = served.locale() == Some(ENGLISH);
    let q = params
        .q
        .map(|text| text.as_str().to_owned())
        .unwrap_or_default();
    let (want_poems, want_poets) = params.types.as_deref().map_or((true, true), |types| {
        (
            types.contains(&SearchTypeParam::Poems),
            types.contains(&SearchTypeParam::Poets),
        )
    });
    let poems_offset = params.poems_cursor.map_or(0, OffsetCursor::offset);
    let poets_offset = params.poets_cursor.map_or(0, OffsetCursor::offset);
    let exact = params.exact == Some(ExactFlag::True);

    let poem_only = [
        ("meter", params.meter.is_empty()),
        ("rhyme", params.rhyme.is_empty()),
        ("theme", params.theme.is_empty()),
        ("poemType", params.poem_type.is_empty()),
        ("collection", params.collection.is_empty()),
    ];
    if want_poets && let Some((name, _)) = poem_only.iter().find(|(_, empty)| !empty) {
        return Err(ProblemDetails::bad_request(&format!(
            "Invalid query parameter `{name}`: filters poems only, send `types=poems`"
        ))
        .into());
    }

    let eras = params.era.into_slugs();
    let poem_params = PoemSearchParams {
        q: q.clone(),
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
        exact,
        english,
    };
    let poet_params = PoetSearchParams {
        q: q.clone(),
        offset: poets_offset,
        page_size: SEARCH_POETS_PER_PAGE,
        eras,
        exact,
        english,
    };
    let poems = async {
        if !want_poems {
            return Ok(None);
        }
        state.search.search_poems(&poem_params).await.map(Some)
    };
    let poets = async {
        if !want_poets {
            return Ok(None);
        }
        state.search.search_poets(&poet_params).await.map(Some)
    };
    let (mut poems, mut poets) = tokio::try_join!(poems, poets)?;
    if let Some(locale) = served.locale() {
        let (poem_hits, poet_hits) = translations::service::search_hits(
            state.translations.as_ref(),
            locale,
            poems
                .as_mut()
                .map(|(hits, _)| std::mem::take(hits))
                .unwrap_or_default(),
            poets
                .as_mut()
                .map(|(hits, _)| std::mem::take(hits))
                .unwrap_or_default(),
        )
        .await?;
        if let Some((hits, _)) = poems.as_mut() {
            *hits = poem_hits;
        }
        if let Some((hits, _)) = poets.as_mut() {
            *hits = poet_hits;
        }
    }

    if !q.is_empty() {
        tracing::Span::current().record("query_text", q.as_str());
    }
    tracing::Span::current().record(
        "poem_count",
        poems
            .as_ref()
            .map_or(0, |(hits, _)| u64::try_from(hits.len()).unwrap_or(u64::MAX)),
    );
    tracing::Span::current().record(
        "poet_count",
        poets
            .as_ref()
            .map_or(0, |(hits, _)| u64::try_from(hits.len()).unwrap_or(u64::MAX)),
    );
    let found = u64::from(poems.as_ref().map_or(0, |(_, total)| *total))
        .saturating_add(u64::from(poets.as_ref().map_or(0, |(_, total)| *total)));
    crate::observability::logging::record_results(found);
    Ok(with_language(
        &served,
        Json(SearchResponse {
            q,
            poems: poems.map(|(hits, total)| {
                PageResponse::at_offset(
                    hits.into_iter().map(PoemResult::from).collect(),
                    total,
                    poems_offset,
                    SEARCH_POEMS_PER_PAGE,
                )
            }),
            poets: poets.map(|(hits, total)| {
                PageResponse::at_offset(
                    hits.into_iter().map(PoetResult::from).collect(),
                    total,
                    poets_offset,
                    SEARCH_POETS_PER_PAGE,
                )
            }),
        }),
    ))
}
