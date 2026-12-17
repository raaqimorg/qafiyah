use axum::extract::{FromRequestParts, Path};
use axum::http::request::Parts;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, de};
use serde_json::json;
use utoipa::ToSchema;
use utoipa::openapi::schema::{ArrayBuilder, ObjectBuilder, Schema, Type};
use utoipa::openapi::{Ref, RefOr};

use crate::features::search::service::normalize_query;
use crate::http::error::{AppError, ProblemDetails};

pub const MAX_FILTER_VALUE_COUNT: usize = 100;
pub const MAX_SEARCH_QUERY_LENGTH: usize = 100;
pub const MAX_TERM_SLUG_LENGTH: usize = 64;

pub struct SafePath<T>(pub T);

impl<S, T> FromRequestParts<S> for SafePath<T>
where
    S: Send + Sync,
    T: DeserializeOwned + Send,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        match Path::<T>::from_request_parts(parts, state).await {
            Ok(path) => Ok(SafePath(path.0)),
            Err(rejection) => Err(ProblemDetails::bad_request(&rejection.body_text()).into()),
        }
    }
}

pub struct SafeQuery<T>(pub T);

pub fn parse_query<T: DeserializeOwned>(raw: &str) -> Result<T, String> {
    let deserializer = serde_html_form::Deserializer::new(form_urlencoded::parse(raw.as_bytes()));
    serde_path_to_error::deserialize(deserializer).map_err(|error| {
        let path = error.path().to_string();
        let reason = error.inner().to_string();
        if path == "." {
            format!("Invalid query string: {reason}")
        } else {
            format!("Invalid query parameter `{path}`: {reason}")
        }
    })
}

impl<S, T> FromRequestParts<S> for SafeQuery<T>
where
    S: Send + Sync,
    T: DeserializeOwned + Send,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        parse_query(parts.uri.query().unwrap_or_default())
            .map(SafeQuery)
            .map_err(|detail| ProblemDetails::bad_request(&detail).into())
    }
}

pub fn invalid_path_slug(reason: &str) -> AppError {
    ProblemDetails::bad_request(&format!("Invalid path parameter `slug`: {reason}")).into()
}

pub fn invalid_query_parameter(name: &str, reason: &str) -> AppError {
    ProblemDetails::bad_request(&format!("Invalid query parameter `{name}`: {reason}")).into()
}

const FOUR_LETTERS: &str = "must be four letters, a to z or A to Z";

#[derive(Debug, Clone, ToSchema)]
#[schema(value_type = String, pattern = "^[a-zA-Z]{4}$")]
pub struct FourLetterSlug(String);

impl FourLetterSlug {
    pub fn parse(raw: &str) -> Result<Self, String> {
        if raw.len() == 4 && raw.bytes().all(|byte| byte.is_ascii_alphabetic()) {
            Ok(Self(raw.to_string()))
        } else {
            Err(FOUR_LETTERS.to_string())
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn into_inner(self) -> String {
        self.0
    }
}

impl<'de> Deserialize<'de> for FourLetterSlug {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

#[derive(Debug, Clone, ToSchema)]
#[schema(value_type = String, pattern = "^[a-z][a-z-]*$", max_length = 64)]
pub struct TransliteratedSlug(String);

impl TransliteratedSlug {
    pub fn parse(raw: &str) -> Result<Self, String> {
        let mut bytes = raw.bytes();
        let starts_lower = bytes.next().is_some_and(|byte| byte.is_ascii_lowercase());
        if starts_lower
            && raw.len() <= MAX_TERM_SLUG_LENGTH
            && bytes.all(|byte| byte.is_ascii_lowercase() || byte == b'-')
        {
            Ok(Self(raw.to_string()))
        } else {
            Err(format!(
                "must be a lowercase slug of letters and hyphens, at most {MAX_TERM_SLUG_LENGTH} characters"
            ))
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn into_inner(self) -> String {
        self.0
    }
}

impl<'de> Deserialize<'de> for TransliteratedSlug {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

#[derive(Debug, Clone)]
pub struct SearchQuery(String);

impl SearchQuery {
    pub fn parse(raw: String) -> Result<Self, String> {
        if raw.chars().count() > MAX_SEARCH_QUERY_LENGTH {
            return Err(format!(
                "must be at most {MAX_SEARCH_QUERY_LENGTH} characters"
            ));
        }
        if raw
            .chars()
            .any(|letter| letter.is_control() && !letter.is_whitespace())
        {
            return Err("must not contain control characters".to_owned());
        }
        let normalized: String = normalize_query(&raw)
            .chars()
            .take(MAX_SEARCH_QUERY_LENGTH)
            .collect();
        Ok(Self(normalized.trim_end().to_owned()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de> Deserialize<'de> for SearchQuery {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(String::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

impl utoipa::PartialSchema for SearchQuery {
    fn schema() -> RefOr<Schema> {
        ObjectBuilder::new()
            .schema_type(Type::String)
            .max_length(Some(MAX_SEARCH_QUERY_LENGTH))
            .into()
    }
}

fn cap_filter_values<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Vec<T>, D::Error> {
    let values = Vec::<T>::deserialize(deserializer)?;
    if values.len() > MAX_FILTER_VALUE_COUNT {
        return Err(de::Error::custom(format!(
            "takes at most {MAX_FILTER_VALUE_COUNT} values"
        )));
    }
    Ok(values)
}

fn filter_schema(item: &str) -> RefOr<Schema> {
    ArrayBuilder::new()
        .items(RefOr::Ref(Ref::from_schema_name(item)))
        .default(Some(json!([])))
        .max_items(Some(MAX_FILTER_VALUE_COUNT))
        .into()
}

#[derive(Debug, Clone, Default)]
pub struct PoetFilter(Vec<FourLetterSlug>);

impl PoetFilter {
    pub fn into_slugs(self) -> Vec<String> {
        self.0.into_iter().map(FourLetterSlug::into_inner).collect()
    }
}

impl<'de> Deserialize<'de> for PoetFilter {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        cap_filter_values(deserializer).map(Self)
    }
}

impl utoipa::PartialSchema for PoetFilter {
    fn schema() -> RefOr<Schema> {
        filter_schema(&FourLetterSlug::name())
    }
}

#[derive(Debug, Clone, Default)]
pub struct TermFilter(Vec<TransliteratedSlug>);

impl TermFilter {
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn into_slugs(self) -> Vec<String> {
        self.0
            .into_iter()
            .map(TransliteratedSlug::into_inner)
            .collect()
    }
}

impl<'de> Deserialize<'de> for TermFilter {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        cap_filter_values(deserializer).map(Self)
    }
}

impl utoipa::PartialSchema for TermFilter {
    fn schema() -> RefOr<Schema> {
        filter_schema(&TransliteratedSlug::name())
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NoParams {}

#[cfg(test)]
mod tests {
    use serde::Deserialize;
    use utoipa::PartialSchema;

    use super::*;
    use crate::http::pagination::PageCursor;

    #[derive(Debug, Deserialize)]
    #[serde(rename_all = "camelCase", deny_unknown_fields)]
    struct Sample {
        poet: String,
        poems_page: Option<u32>,
    }

    #[test]
    fn a_valid_query_string_becomes_its_struct() {
        let sample: Sample = parse_query("poet=PAKT&poemsPage=2").unwrap();
        assert_eq!(sample.poet, "PAKT");
        assert_eq!(sample.poems_page, Some(2));
    }

    #[test]
    fn a_refusal_names_the_parameter_that_failed() {
        assert_eq!(
            parse_query::<Sample>("poet=PAKT&poemsPage=x").unwrap_err(),
            "Invalid query parameter `poemsPage`: invalid digit found in string"
        );
        assert_eq!(
            parse_query::<Sample>("poet=PAKT&eras=jahili").unwrap_err(),
            "Invalid query parameter `eras`: unknown field `eras`, expected `poet` or `poemsPage`"
        );
        assert_eq!(
            parse_query::<Sample>("poet=PAKT&poet=oNbs").unwrap_err(),
            "Invalid query parameter `poet`: unsupported value"
        );
    }

    #[test]
    fn an_error_without_a_parameter_names_the_query_string() {
        assert_eq!(
            parse_query::<Sample>("poemsPage=2").unwrap_err(),
            "Invalid query string: missing field `poet`"
        );
    }

    #[test]
    fn decoding_never_panics_on_arbitrary_query_strings() {
        use crate::features::poems::handlers::{FacetsParams, PoemsParams, RandomParams};
        use crate::features::poets::handlers::PoetsParams;
        use crate::features::search::handlers::SearchParams;
        use crate::http::extract::NoParams;
        use crate::http::pagination::SlugPageParams;

        let mut rng = crate::test_support::Rng::new(11);
        let alphabet = [
            "a", "=", "&", "[", "]", "%", "0", "9", "+", "query", "cursor", "sections", "era", "ع",
            "😀", "\u{0}",
        ];
        for _ in 0..3_000 {
            let len = rng.below(24);
            let raw: String = (0..len).map(|_| rng.pick(&alphabet)).collect();
            let _result = parse_query::<PoemsParams>(&raw);
            let _result = parse_query::<FacetsParams>(&raw);
            let _result = parse_query::<RandomParams>(&raw);
            let _result = parse_query::<PoetsParams>(&raw);
            let _result = parse_query::<SearchParams>(&raw);
            let _result = parse_query::<SlugPageParams>(&raw);
            let _result = parse_query::<NoParams>(&raw);
        }
    }

    #[derive(Debug, Deserialize)]
    struct Filters {
        #[serde(default)]
        poet: PoetFilter,
        #[serde(default)]
        era: TermFilter,
    }

    fn filters(raw: &str) -> Result<Filters, String> {
        serde_html_form::from_str(raw).map_err(|error| error.to_string())
    }

    #[test]
    fn a_four_letter_slug_is_exactly_four_ascii_letters() {
        assert_eq!(FourLetterSlug::parse("TnKK").unwrap().as_str(), "TnKK");
        for raw in ["", "abc", "abcde", "ab1d", "عربي", "ab d"] {
            assert_eq!(
                FourLetterSlug::parse(raw).unwrap_err(),
                FOUR_LETTERS,
                "{raw}"
            );
        }
    }

    #[test]
    fn a_transliterated_slug_is_lowercase_letters_and_hyphens_up_to_sixty_four() {
        for raw in ["abbasi", "al-tawil", "a", "a-", "a--b"] {
            assert!(TransliteratedSlug::parse(raw).is_ok(), "{raw}");
        }
        assert!(TransliteratedSlug::parse(&"a".repeat(64)).is_ok());
        for raw in ["", "-abbasi", "Abbasi", "abbasi1", "abbasi_x", "عربي"] {
            assert!(TransliteratedSlug::parse(raw).is_err(), "{raw}");
        }
        assert!(TransliteratedSlug::parse(&"a".repeat(65)).is_err());
    }

    #[test]
    fn slug_checks_never_accept_a_byte_outside_their_alphabet() {
        let mut rng = crate::test_support::Rng::new(5);
        for _ in 0..5_000 {
            let len = usize::try_from(rng.below(12)).expect("bounded length");
            let raw = String::from_utf8_lossy(&rng.bytes(len)).into_owned();
            if TransliteratedSlug::parse(&raw).is_ok() {
                assert!(raw.bytes().all(|b| b.is_ascii_lowercase() || b == b'-'));
                assert!(raw.as_bytes()[0].is_ascii_lowercase());
            }
            if FourLetterSlug::parse(&raw).is_ok() {
                assert_eq!(raw.len(), 4);
                assert!(raw.bytes().all(|b| b.is_ascii_alphabetic()));
            }
        }
    }

    #[test]
    fn search_text_is_capped_at_a_hundred_characters() {
        assert!(SearchQuery::parse("ا".repeat(100)).is_ok());
        assert!(SearchQuery::parse("ا".repeat(101)).is_err());
        assert!(SearchQuery::parse("😀".repeat(100)).is_ok());
        assert!(SearchQuery::parse("😀".repeat(101)).is_err());
        assert!(SearchQuery::parse(format!("ح{}", "\u{0651}".repeat(99))).is_ok());
        assert_eq!(
            SearchQuery::parse(format!("ح{}", "\u{0651}".repeat(100))).unwrap_err(),
            "must be at most 100 characters"
        );
    }

    #[test]
    fn search_text_is_normalized_and_capped_after_normalization() {
        let expanded = SearchQuery::parse("\u{FDFA}".repeat(100)).unwrap();
        assert!(expanded.as_str().chars().count() <= 100);
        assert_eq!(
            SearchQuery::parse("عنترة\tبن\n شداد ".to_owned())
                .unwrap()
                .as_str(),
            "عنترة بن شداد"
        );
    }

    #[test]
    fn search_text_with_a_control_character_is_refused() {
        assert_eq!(
            SearchQuery::parse("كتاب\0".to_owned()).unwrap_err(),
            "must not contain control characters"
        );
        assert!(SearchQuery::parse("كتاب\u{7}".to_owned()).is_err());
    }

    #[test]
    fn filters_read_repeated_keys_and_stop_at_one_hundred_values() {
        let read = filters("era=jahili&era=abbasi&poet=PAKT").unwrap();
        assert_eq!(read.era.into_slugs(), ["jahili", "abbasi"]);
        assert_eq!(read.poet.into_slugs(), ["PAKT"]);
        assert!(filters("").unwrap().era.is_empty());
        let hundred = vec!["era=jahili"; 100].join("&");
        assert_eq!(filters(&hundred).unwrap().era.into_slugs().len(), 100);
        let error = filters(&format!("{hundred}&era=jahili")).unwrap_err();
        assert!(error.contains("takes at most 100 values"), "{error}");
        assert!(filters("era=").is_err());
        assert!(filters("era=jahili&era=JAHILI").is_err());
    }

    #[test]
    fn each_value_type_documents_the_rule_it_checks() {
        assert_eq!(
            serde_json::to_value(PageCursor::<i32>::schema()).unwrap(),
            json!({ "type": "string", "maxLength": 512, "pattern": "^[A-Za-z0-9_-]+$" })
        );
        assert_eq!(
            serde_json::to_value(SearchQuery::schema()).unwrap(),
            json!({ "type": "string", "maxLength": 100 })
        );
        assert_eq!(
            serde_json::to_value(TermFilter::schema()).unwrap(),
            json!({
                "type": "array",
                "items": { "$ref": "#/components/schemas/TransliteratedSlug" },
                "default": [],
                "maxItems": 100
            })
        );
        assert_eq!(
            serde_json::to_value(TransliteratedSlug::schema()).unwrap(),
            json!({ "type": "string", "maxLength": 64, "pattern": "^[a-z][a-z-]*$" })
        );
    }

    #[test]
    fn no_params_accepts_only_an_empty_query() {
        assert!(serde_html_form::from_str::<NoParams>("").is_ok());
        assert!(serde_html_form::from_str::<NoParams>("cursor=x").is_err());
    }
}
