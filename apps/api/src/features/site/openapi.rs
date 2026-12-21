use utoipa::openapi::external_docs::ExternalDocsBuilder;
use utoipa::openapi::header::{Header, HeaderBuilder};
use utoipa::openapi::schema::{ObjectBuilder, Type};
use utoipa::openapi::security::{ApiKey, ApiKeyValue, SecurityRequirement, SecurityScheme};
use utoipa::openapi::{
    Components, ContactBuilder, OpenApi as Document, RefOr, ResponseBuilder, ServerBuilder,
};
use utoipa::{Modify, OpenApi};

use crate::API_V1_PREFIX;
use crate::features::accounts::api_keys::service::API_KEY_HEADER;
use crate::features::poems::types::RandomPoemOption;
use crate::features::search::types::SearchSection;
use crate::features::site::handlers::PRODUCTION_SITE_URL;
use crate::features::site::handlers::SITE_NAME_EN;
use crate::http::error::ProblemDetails;
use crate::http::extract::{FourLetterSlug, TransliteratedSlug};
use crate::rate_limit::layer::{
    RATE_LIMIT_LIMIT_HEADER, RATE_LIMIT_REMAINING_HEADER, RATE_LIMIT_RESET_HEADER,
};

#[derive(utoipa::IntoResponses)]
pub enum ListErrors {
    #[response(
        status = 400,
        description = "A query or path parameter is invalid or unknown; `detail` names it"
    )]
    BadRequest(ProblemDetails),
    #[response(
        status = 429,
        description = "Too many requests",
        headers(
            ("x-ratelimit-limit" = i64, description = "Requests allowed per hour"),
            ("x-ratelimit-remaining" = i64, description = "Requests left in the current hour"),
            ("x-ratelimit-reset" = i64, description = "Unix seconds at which the window resets"),
            ("retry-after" = i64, description = "Seconds until the window resets"),
        )
    )]
    TooManyRequests(ProblemDetails),
    #[response(status = 500, description = "Internal server error")]
    Internal(ProblemDetails),
    #[response(
        status = 503,
        description = "Temporarily unavailable; retry after `Retry-After` seconds",
        headers(
            ("retry-after" = i64, description = "Seconds to wait before retrying"),
        )
    )]
    Unavailable(ProblemDetails),
}

#[derive(utoipa::IntoResponses)]
pub enum LookupErrors {
    #[response(
        status = 400,
        description = "A query or path parameter is invalid or unknown; `detail` names it"
    )]
    BadRequest(ProblemDetails),
    #[response(status = 404, description = "Not found")]
    NotFound(ProblemDetails),
    #[response(
        status = 429,
        description = "Too many requests",
        headers(
            ("x-ratelimit-limit" = i64, description = "Requests allowed per hour"),
            ("x-ratelimit-remaining" = i64, description = "Requests left in the current hour"),
            ("x-ratelimit-reset" = i64, description = "Unix seconds at which the window resets"),
            ("retry-after" = i64, description = "Seconds until the window resets"),
        )
    )]
    TooManyRequests(ProblemDetails),
    #[response(status = 500, description = "Internal server error")]
    Internal(ProblemDetails),
    #[response(
        status = 503,
        description = "Temporarily unavailable; retry after `Retry-After` seconds",
        headers(
            ("retry-after" = i64, description = "Seconds to wait before retrying"),
        )
    )]
    Unavailable(ProblemDetails),
}

pub fn finish_document(doc: &mut Document) {
    doc.info.contact = Some(
        ContactBuilder::new()
            .name(Some(SITE_NAME_EN))
            .url(Some(PRODUCTION_SITE_URL))
            .build(),
    );
    doc.info.terms_of_service = Some(format!("{PRODUCTION_SITE_URL}/terms"));
    doc.external_docs = Some(
        ExternalDocsBuilder::new()
            .url(format!("{PRODUCTION_SITE_URL}/developers"))
            .description(Some("Guides, rate limits, and free API keys"))
            .build(),
    );
    doc.servers = Some(vec![ServerBuilder::new().url(API_V1_PREFIX).build()]);
    ProblemContentType.modify(doc);
    add_api_key_scheme(doc);
    add_response_headers(doc);
}

const RATE_LIMIT_HEADERS: [(&str, &str); 3] = [
    (RATE_LIMIT_LIMIT_HEADER, "Requests allowed per hour"),
    (
        RATE_LIMIT_REMAINING_HEADER,
        "Requests left in the current hour",
    ),
    (
        RATE_LIMIT_RESET_HEADER,
        "Unix seconds at which the window resets",
    ),
];

fn build_header(schema_type: Type, description: &str) -> RefOr<Header> {
    RefOr::T(
        HeaderBuilder::new()
            .schema(Some(ObjectBuilder::new().schema_type(schema_type)))
            .description(Some(description))
            .build(),
    )
}

fn add_api_key_scheme(doc: &mut Document) {
    doc.components.get_or_insert_with(Components::new).add_security_scheme(
        "apiKey",
        SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::with_description(
            API_KEY_HEADER,
            "Optional. A free API key from https://qafiyah.com/developers raises the request limits. An unknown API key counts as no API key.",
        ))),
    );
    doc.security = Some(vec![
        SecurityRequirement::default(),
        SecurityRequirement::new("apiKey", Vec::<String>::new()),
    ]);
}

fn add_response_headers(doc: &mut Document) {
    for item in doc.paths.paths.values_mut() {
        let Some(operation) = item.get.as_mut() else {
            continue;
        };
        let responses = &mut operation.responses.responses;
        if let Some(RefOr::T(ok)) = responses.get_mut("200")
            && ok.content.contains_key("application/json")
        {
            ok.headers.insert(
                "ETag".to_string(),
                build_header(
                    Type::String,
                    "Send back in If-None-Match to get 304 while the data is unchanged",
                ),
            );
            responses.insert(
                "304".to_string(),
                RefOr::T(
                    ResponseBuilder::new()
                        .description("Not modified: the If-None-Match ETag still matches, so the body is empty.")
                        .build(),
                ),
            );
        }
        for response in responses.values_mut() {
            let RefOr::T(response) = response else {
                continue;
            };
            for (name, description) in RATE_LIMIT_HEADERS {
                response
                    .headers
                    .entry(name.to_string())
                    .or_insert_with(|| build_header(Type::Integer, description));
            }
        }
    }
}

pub struct ProblemContentType;

impl Modify for ProblemContentType {
    fn modify(&self, openapi: &mut Document) {
        for item in openapi.paths.paths.values_mut() {
            let operations = [
                item.get.as_mut(),
                item.put.as_mut(),
                item.post.as_mut(),
                item.delete.as_mut(),
                item.options.as_mut(),
                item.head.as_mut(),
                item.patch.as_mut(),
                item.trace.as_mut(),
            ];
            for operation in operations.into_iter().flatten() {
                for (status, response) in operation.responses.responses.iter_mut() {
                    if status.parse::<u16>().is_ok_and(|code| code < 400) {
                        continue;
                    }
                    let RefOr::T(response) = response else {
                        continue;
                    };
                    if let Some(body) = response.content.shift_remove("application/json") {
                        response
                            .content
                            .insert("application/problem+json".to_string(), body);
                    }
                }
            }
        }
    }
}

#[derive(OpenApi)]
#[openapi(
    info(
        title = "Qafiyah API",
        version = "1.0.0",
        description = "Public, read-only REST API for Qafiyah, a catalog of Arabic poetry from the pre-Islamic era to the present: poems with their full verse text, poets, and the eras, meters, rhymes, themes, poem types, and collections that classify them, with full-text search over poems and poets.

Conventions:
- Every endpoint is GET. Responses are JSON, except `GET /poems/random`, which answers in plain text.
- No API key is needed. An anonymous client gets 60 requests an hour per IP address (an IPv6 /64 counts as one address, and its /48 shares ten times that). A free API key from https://qafiyah.com/developers, sent in the `x-api-key` header, gives 500 requests an hour and 10 a second, and at most 1,500 an hour from any one IP address. An unknown API key counts as no API key, so check `x-ratelimit-limit` after adding one.
- Every rate-limited response, errors included, carries `x-ratelimit-limit`, `x-ratelimit-remaining`, and `x-ratelimit-reset` (Unix seconds). Past the limit the answer is 429 with `Retry-After`. When the API is briefly overloaded, it is 503 with `Retry-After`.
- Poems and poets are addressed by four-letter, case-sensitive slugs (`gnNg`, `PAKT`), and eras, meters, rhymes, themes, poem types, and collections by lowercase transliterated slugs (`jahili`, `altawil`). Take them from list responses.
- Paged lists (`GET /poems`, `GET /poems/slugs`, `GET /poets`, `GET /poets/slugs`, `GET /feelings/{slug}/verses`, and `GET /word-endings/{slug}/words`) return `totalCount`, `nextCursor`, and `previousCursor`. For the next page, send `nextCursor` back as `cursor`. `nextCursor` is null on the last page and `previousCursor` on the first. `cursor` is the page's own cursor, as `nextCursor` gave it, and null on the first page. A page that `previousCursor` opened has the same items, so link to a page by its `cursor`. A cursor works only on the list that gave it out. `GET /search` pages its two sections with `poemsCursor` and `poetsCursor`. The taxonomy lists return every term at once.
- To select several values of one filter, repeat the parameter once per value.
- Unknown query parameters are refused with 400, and every 400's `detail` names the parameter at fault, so a misspelled filter fails instead of returning unfiltered results.
- JSON responses carry an `ETag`. Send it back in `If-None-Match` to get 304 Not Modified while the data is unchanged.
- Errors are RFC 9457 problem details served as `application/problem+json`, with a stable `code`.

The API's code is MIT licensed: https://github.com/raaqimorg/qafiyah",
        license(name = "MIT", identifier = "MIT"),
    ),
    paths(crate::features::poems::handlers::random),
    tags(
        (name = "poems", description = "Browse, filter, and retrieve poems and their full verse text."),
        (name = "poets", description = "Browse and retrieve poets, searchable by name and filterable by era."),
        (name = "search", description = "Full-text search across poems and poets with filters."),
        (name = "eras", description = "Literary eras (al-usur al-adabiyya) used to classify poems and poets."),
        (name = "meters", description = "Prosodic meters (al-buhur) of classical Arabic poetry."),
        (name = "rhymes", description = "Rhyme letters (al-qawafi) used to classify poems."),
        (name = "themes", description = "Thematic categories (al-aghrad) of poems."),
        (name = "feelings", description = "The Feelings Wheel in Arabic, and the classical verses that express each feeling."),
        (name = "word-endings", description = "The words of the catalog's poems by their last one to four letters."),
        (name = "collections", description = "Curated collections (al-dawawin) of poems."),
        (name = "poem-types", description = "Poem types (anwa' al-qasida): `amudi`, `hurr`, and `nabati`."),
        (name = "locales", description = "The locales, other than Arabic, that the catalog is translated into. Pass one as `locale` to a read route."),
    ),
    components(schemas(
        ProblemDetails,
        FourLetterSlug,
        TransliteratedSlug,
        SearchSection,
        RandomPoemOption,
    )),
)]
pub struct ApiDoc;

#[cfg(test)]
mod tests {
    use crate::build_openapi_document;

    #[test]
    fn declares_every_route_path() {
        let doc = build_openapi_document();
        let paths: Vec<&str> = doc.paths.paths.keys().map(String::as_str).collect();
        assert_eq!(paths.len(), 30, "expected 30 paths, got {paths:?}");
        for expected in [
            "/collections",
            "/collections/{slug}",
            "/eras",
            "/eras/{slug}",
            "/feelings",
            "/locales",
            "/feelings/{slug}",
            "/feelings/{slug}/verses",
            "/meters",
            "/meters/{slug}",
            "/poem-types",
            "/poem-types/{slug}",
            "/poems",
            "/poems/count",
            "/poems/facets",
            "/poems/random",
            "/poems/slugs",
            "/poems/{slug}",
            "/poets",
            "/poets/slugs",
            "/poets/{slug}",
            "/rhymes",
            "/rhymes/{slug}",
            "/search",
            "/themes",
            "/themes/{slug}",
            "/word-endings",
            "/word-endings/slugs",
            "/word-endings/{slug}",
            "/word-endings/{slug}/words",
        ] {
            assert!(paths.contains(&expected), "missing path {expected}");
        }
    }

    #[test]
    fn the_committed_document_is_current() {
        const COMMITTED: &str = include_str!("../../../generated/openapi/openapi.json");
        let committed: serde_json::Value =
            serde_json::from_str(COMMITTED).expect("the committed document is malformed");
        let generated = serde_json::to_value(build_openapi_document()).expect("serializable");
        assert_eq!(
            committed, generated,
            "apps/api/generated/openapi/openapi.json is stale; run: bun run openapi:generate"
        );
    }

    #[test]
    fn caps_every_filter_array_and_nothing_else() {
        let json = serde_json::to_value(build_openapi_document()).expect("serializable");
        let mut filters = 0;
        for (path, item) in json["paths"].as_object().expect("paths") {
            for parameter in item["get"]["parameters"].as_array().into_iter().flatten() {
                let schema = &parameter["schema"];
                if schema["items"].is_null() {
                    continue;
                }
                let name = parameter["name"].as_str().expect("a name");
                if name == "sections" {
                    assert!(schema["maxItems"].is_null(), "{path} sections");
                    assert!(schema["default"].is_null(), "{path} sections");
                    continue;
                }
                filters += 1;
                assert_eq!(schema["maxItems"], 100, "{path} {name}");
                assert_eq!(schema["default"], serde_json::json!([]), "{path} {name}");
            }
        }
        assert_eq!(
            filters, 17,
            "expected seventeen filter params, found {filters}"
        );
    }

    #[test]
    fn labels_error_responses_as_problem_json() {
        let doc = build_openapi_document();
        let json = serde_json::to_value(&doc).expect("serializable");
        let responses = &json["paths"]["/meters/{slug}"]["get"]["responses"];
        assert!(responses["404"]["content"]["application/problem+json"].is_object());
        assert!(responses["404"]["content"]["application/json"].is_null());
        assert!(responses["200"]["content"]["application/json"].is_object());
    }
}
