use serde_json::{Map, Value, json};

use crate::constants::ES_MAX_RESULT_WINDOW;
use crate::domain::paging::Cursor;
use crate::domain::search::{PoemSearchParams, PoetListParams, PoetSearchParams};

pub(crate) const RECALL_FLOOR: &str = "2<75%";
pub(crate) const ALL_BUT_ONE: &str = "2<-1";
pub(crate) const POET_NAME: &str = "poetName";
pub(crate) const POET_NAME_FORMS: &str = "poetName.name";
pub(crate) const POET_WHOLE_NAME: &str = "poetName.compact";
pub(crate) const WHOLE_POET_NAME_MIN_WORDS: usize = 2;
pub(crate) const POET_POEMS_COUNT: &str = "poetPoemsCount";
pub(crate) const ONE_WORD_POET_MIN_POEMS: i64 = 100;
pub(crate) const FUZZY_WORD_MIN_LETTERS: usize = 5;
pub(crate) const WORD_PAIRS_MIN_WORDS: usize = 6;
pub(crate) const WORD_PAIRS_ONE_WRONG_WORD_BREAKS: usize = 2;
pub(crate) const COLLECTION_NAME: &str = "collectionName";
pub(crate) const NAMED_COLLECTION_WORDS: &str = "-1";
pub(crate) const NAMED_COLLECTION_AND_POET_WORDS: &str = "-1";

pub(crate) const CLASSICAL_ERA_SLUGS: [&str; 8] = [
    "jahili", "islami", "umawi", "abbasi", "andalusi", "fatimi", "ayyubi", "mamluki",
];
pub(crate) const CLASSICAL_ERA_WEIGHT: f64 = 1.1;
pub(crate) const ALTERNATE_READING_WEIGHT: f64 = 0.5;
pub(crate) const TYPED_HAMZA_WEIGHT: f64 = 32.0;
pub(crate) const POPULARITY_WEIGHT: f64 = 2.0;
pub(crate) const POPULARITY_PIVOT: f64 = 20.0;
pub(crate) const VIEWERS: &str = "viewers";
pub(crate) const STANDALONE_HAMZA: char = 'ء';
pub(crate) const HAMZA_FORMS: [char; 6] = ['ء', 'أ', 'إ', 'آ', 'ؤ', 'ئ'];
pub(crate) const VERBATIM_MIN_WORDS: usize = 3;
pub(crate) const FIRST_LETTER_TYPO_MIN_WORDS: usize = 2;
pub(crate) const VERBATIM_FLOOR: f64 = 100_000_000.0;
pub(crate) const VERBATIM_ERA_STEP: f64 = 1_000_000.0;
pub(crate) const VERBATIM_TIE_BREAKER: f64 = 0.01;
pub(crate) const NAME_FUZZINESS: &str = "AUTO:4,7";
pub(crate) const SIMILARITY_ONLY_REWRITE: &str = "top_terms_boost_50";
pub(crate) const TEXT_FIELDS: [&str; 2] = ["title", "content"];
pub(crate) const PARTICLE_SPACINGS: [&str; 2] =
    ["arabic_particles_split", "arabic_particles_joined"];
pub(crate) const RESPACED_SHARE: i64 = 2;
pub(crate) const LEADING_REQUEST_WORDS: [&str; 11] = [
    "قصيده",
    "القصيده",
    "قصائد",
    "ابيات",
    "شعر",
    "اشعار",
    "ديوان",
    "الشاعر",
    "كلمات",
    "شرح",
    "للشاعر",
];
pub(crate) const REQUEST_WORD_ANYWHERE: &str = "للشاعر";
pub(crate) const ABOUT_WORD_AFTER_A_REQUEST_WORD: &str = "عن";
pub(crate) const TYPED_FIELDS: [&str; 2] = ["title.hamza", "content.hamza"];
pub(crate) const SPELLED_FIELDS: [&str; 2] = ["title.spelled", "content.spelled"];

pub(crate) mod tier {
    pub(crate) const SURFACE_EXACT: i64 = 32768;
    pub(crate) const NAMED_COLLECTION: i64 = SURFACE_EXACT * 1024;
    pub(crate) const WHOLE_POET_NAME: i64 = NAMED_COLLECTION;
    pub(crate) const TITLE_EXACT: i64 = TITLE_START + TITLE_START / 10;
    pub(crate) const TITLE_START: i64 = SURFACE_EXACT * 64;
    pub(crate) const WORD_OF_POET_NAME: i64 = TITLE_START / 2;
    pub(crate) const SURFACE_PHRASE: i64 = 4096;
    pub(crate) const STEM_PHRASE: i64 = 512;
    pub(crate) const FUZZY_PHRASE: i64 = SURFACE_PHRASE;
    pub(crate) const WORD_PAIR: i64 = STEM_PHRASE;
    pub(crate) const SURFACE_ALL: i64 = 64;
    pub(crate) const STEM_ALL: i64 = 8;
    pub(crate) const SURFACE_MOST: i64 = 4;
    pub(crate) const STEM_SOME: i64 = 1;
}

pub(crate) const POET_POPULARITY_FACTOR: f64 = 0.01;

pub(crate) mod poet_boost {
    pub(crate) const EXACT: i64 = 12;
    pub(crate) const PHRASE: i64 = 6;
    pub(crate) const STEMMED: i64 = 3;
    pub(crate) const PREFIX: i64 = 2;
    pub(crate) const FUZZY: i64 = 1;
}

struct FieldSpec {
    name: &'static str,
    surface_weight: i64,
    supports_exact: bool,
    shares_words_with_poet: bool,
}

const TITLE: FieldSpec = FieldSpec {
    name: "title",
    surface_weight: 4,
    supports_exact: true,
    shares_words_with_poet: false,
};

const CONTENT: FieldSpec = FieldSpec {
    name: "content",
    surface_weight: 1,
    supports_exact: false,
    shares_words_with_poet: true,
};

const POEM_FIELDS: [FieldSpec; 2] = [TITLE, CONTENT];

fn term_filters(facets: &[(&str, &[String])]) -> Vec<Value> {
    facets
        .iter()
        .filter(|(_, values)| !values.is_empty())
        .map(|(field, values)| json!({ "terms": { *field: values } }))
        .collect()
}

fn recall_gate(q: &str, fields: &[FieldSpec]) -> Value {
    let mut surface: Vec<String> = fields.iter().map(|field| field.name.to_string()).collect();
    surface.push(POET_NAME.into());
    let stemmed: Vec<String> = surface
        .iter()
        .map(|name| format!("{name}.stemmed"))
        .collect();
    let mut admitted = vec![
        json!({ "multi_match": {
            "query": q,
            "type": "cross_fields",
            "fields": stemmed,
            "minimum_should_match": RECALL_FLOOR,
        } }),
        json!({ "multi_match": {
            "query": q,
            "type": "cross_fields",
            "fields": surface,
            "operator": "and",
        } }),
        named_collection(q),
        collection_poem(q),
        json!({ "match_phrase": { POET_NAME_FORMS: q } }),
    ];
    admitted.extend(respaced_phrases(q));
    admitted.extend(word_pairs(q));
    json!({ "bool": { "should": admitted, "minimum_should_match": 1 } })
}

fn respaced_phrases(q: &str) -> Vec<Value> {
    PARTICLE_SPACINGS
        .iter()
        .map(|analyzer| {
            json!({ "multi_match": {
                "query": q,
                "type": "phrase",
                "fields": TEXT_FIELDS,
                "analyzer": analyzer,
            } })
        })
        .collect()
}

fn respaced_phrase_in(field: &str, q: &str, boost: i64) -> Vec<Value> {
    PARTICLE_SPACINGS
        .iter()
        .map(|analyzer| {
            json!({ "match_phrase": { field: {
                "query": q,
                "analyzer": analyzer,
                "boost": boost,
            } } })
        })
        .collect()
}

fn phrase_in_any_spacing(field: &str, q: &str, boost: i64) -> Value {
    let mut spacings = vec![json!({ "match_phrase": { field: { "query": q, "boost": boost } } })];
    spacings.extend(respaced_phrase_in(field, q, boost / RESPACED_SHARE));
    json!({ "dis_max": { "queries": spacings } })
}

fn fuzzy_phrase(q: &str) -> Value {
    let words: Vec<Value> = q
        .split_whitespace()
        .map(|word| {
            if folded(word).chars().count() >= FUZZY_WORD_MIN_LETTERS {
                json!({ "fuzzy": { "term": word, "prefix_length": 1 } })
            } else {
                json!({ "match": { "query": word } })
            }
        })
        .collect();
    json!({ "intervals": { "content": { "all_of": {
        "ordered": true,
        "max_gaps": 0,
        "intervals": words,
    } } } })
}

fn word_pairs(q: &str) -> Option<Value> {
    let words: Vec<&str> = q
        .split_whitespace()
        .filter(|word| word.chars().any(char::is_alphanumeric))
        .collect();
    (words.len() >= WORD_PAIRS_MIN_WORDS).then(|| {
        let pairs: Vec<Value> = words
            .windows(2)
            .map(|pair| {
                constant(
                    json!({ "match_phrase": { "content": pair.join(" ") } }),
                    tier::WORD_PAIR,
                )
            })
            .collect();
        let found = pairs.len().saturating_sub(WORD_PAIRS_ONE_WRONG_WORD_BREAKS);
        json!({ "bool": { "should": pairs, "minimum_should_match": found } })
    })
}

fn constant(filter: Value, boost: i64) -> Value {
    json!({ "constant_score": { "filter": filter, "boost": boost } })
}

fn collection_poem(q: &str) -> Value {
    json!({ "bool": {
        "must": [
            { "match": { format!("{COLLECTION_NAME}.stemmed"): q } },
            { "match": { POET_NAME_FORMS: {
                "query": q,
                "minimum_should_match": NAMED_COLLECTION_AND_POET_WORDS,
            } } },
        ],
    } })
}

fn named_collection(q: &str) -> Value {
    json!({ "bool": {
        "must": [
            { "match": { COLLECTION_NAME: q } },
            { "multi_match": {
                "query": q,
                "type": "cross_fields",
                "fields": [COLLECTION_NAME, POET_NAME],
                "minimum_should_match": NAMED_COLLECTION_WORDS,
            } },
        ],
    } })
}

fn words_of(q: &str, field: &FieldSpec, subfield: &str, how: Value, boost: i64) -> Value {
    let name = format!("{}{subfield}", field.name);
    let mut options = how;
    if let Some(map) = options.as_object_mut() {
        map.insert("query".into(), json!(q));
        map.insert("boost".into(), json!(boost));
    }
    if field.shares_words_with_poet {
        if let Some(map) = options.as_object_mut() {
            map.insert("type".into(), json!("cross_fields"));
            map.insert(
                "fields".into(),
                json!([name, format!("{POET_NAME}{subfield}")]),
            );
        }
        json!({ "multi_match": options })
    } else {
        json!({ "match": { name: options } })
    }
}

fn ranking_clauses(q: &str, fields: &[FieldSpec], verbatim: bool) -> Vec<Value> {
    let mut should = Vec::new();
    for field in fields {
        let name = field.name;
        let weight = field.surface_weight;
        if field.supports_exact && verbatim {
            should.push(json!({ "term": { format!("{name}.exact"): {
                "value": q,
                "boost": tier::SURFACE_EXACT.saturating_mul(weight),
            } } }));
        } else if field.supports_exact {
            let typed = hamza_words(q);
            let spelled_as_typed = (!typed.is_empty()).then(|| {
                json!({ "match": { format!("{name}.spelled"): {
                    "query": typed.join(" "),
                    "operator": "and",
                } } })
            });
            let titled = |found: Value, spaced: Value, boost: i64| {
                let mut filter = vec![found, spaced];
                filter.extend(spelled_as_typed.clone());
                constant(json!({ "bool": { "filter": filter } }), boost)
            };
            let as_typed = json!({ "match_phrase": { name: q } });
            let respaced = json!({ "bool": {
                "should": respaced_phrase_in(name, q, 1),
                "minimum_should_match": 1,
            } });
            let starts = json!({ "prefix": { format!("{name}.exact"): q } });
            should.push(titled(
                json!({ "term": { format!("{name}.exact"): q } }),
                as_typed.clone(),
                tier::TITLE_EXACT,
            ));
            should.push(json!({ "dis_max": { "queries": [
                titled(starts.clone(), as_typed, tier::TITLE_START),
                titled(starts, respaced, tier::TITLE_START / RESPACED_SHARE),
            ] } }));
        }
        should.push(phrase_in_any_spacing(
            name,
            q,
            tier::SURFACE_PHRASE.saturating_mul(weight),
        ));
        should.push(json!({ "match_phrase": { format!("{name}.stemmed"): {
            "query": q,
            "boost": tier::STEM_PHRASE,
        } } }));
        should.push(words_of(
            q,
            field,
            "",
            json!({ "operator": "and" }),
            tier::SURFACE_ALL.saturating_mul(weight),
        ));
        should.push(words_of(
            q,
            field,
            ".stemmed",
            json!({ "operator": "and" }),
            tier::STEM_ALL,
        ));
        should.push(words_of(
            q,
            field,
            "",
            json!({ "minimum_should_match": ALL_BUT_ONE }),
            tier::SURFACE_MOST.saturating_mul(weight),
        ));
        should.push(json!({ "match": { format!("{name}.stemmed"): {
            "query": q,
            "boost": tier::STEM_SOME,
        } } }));
    }
    should
}

fn highlight(
    number_of_fragments: u32,
    fragment_size: Option<u32>,
    field: &str,
    matched: &[&str],
) -> Value {
    let mut body = json!({
        "pre_tags": ["<mark>"],
        "post_tags": ["</mark>"],
        "number_of_fragments": number_of_fragments,
        "fields": { field: { "matched_fields": matched } },
    });
    if let (Some(size), Some(object)) = (fragment_size, body.as_object_mut()) {
        object.insert("fragment_size".into(), json!(size));
    }
    body
}

fn body(
    from: u32,
    size: u32,
    window: u32,
    query: Value,
    sort: Option<Value>,
    hl: Option<Value>,
) -> Value {
    let mut map = Map::new();
    map.insert("from".into(), json!(from));
    map.insert("size".into(), json!(size));
    map.insert("track_total_hits".into(), json!(window));
    map.insert("query".into(), query);
    if let Some(sort) = sort {
        map.insert("sort".into(), sort);
    }
    if let Some(hl) = hl {
        map.insert("highlight".into(), hl);
    }
    Value::Object(map)
}

pub fn poem_search_body(params: &PoemSearchParams) -> Value {
    let has_text = !params.q.is_empty();
    let searched = if params.exact {
        params.q.clone()
    } else {
        without_request_words(&params.q)
    };
    let asked = searched != params.q;
    let topic = asked_topic(&searched).filter(|_| asked);
    let q = topic.unwrap_or(searched.as_str());
    let filters = term_filters(&[
        ("poetSlug", &params.poet_slugs),
        ("eraSlug", &params.era_slugs),
        ("meterSlug", &params.meter_slugs),
        ("themeSlug", &params.theme_slugs),
        ("rhymeSlug", &params.rhyme_slugs),
        ("poemTypeSlug", &params.poem_type_slugs),
        ("collectionSlug", &params.collection_slugs),
    ]);

    let favor_classical = params.era_slugs.is_empty();
    let verbatim = word_count(q) >= VERBATIM_MIN_WORDS;
    let query = if !has_text {
        let mut primaries = filters;
        primaries.push(json!({ "term": { "isPrimary": true } }));
        let browse = json!({ "bool": { "must": [{ "match_all": {} }], "filter": primaries } });
        if favor_classical {
            scored(browse, vec![classical_era_function()])
        } else {
            browse
        }
    } else if params.exact {
        let exact = phrase(q, TYPED_FIELDS);
        if verbatim {
            json!({ "bool": {
                "must": [verbatim_first(exact.clone(), exact)],
                "filter": filters,
            } })
        } else {
            scored(
                json!({ "bool": { "must": [exact], "filter": filters } }),
                vec![alternate_reading_function()],
            )
        }
    } else {
        let mut gate = vec![recall_gate(q, &POEM_FIELDS)];
        gate.extend(filters);
        let mut ranking = ranking_clauses(q, &POEM_FIELDS, verbatim);
        if verbatim {
            ranking.push(constant(fuzzy_phrase(q), tier::FUZZY_PHRASE));
        }
        ranking.extend(word_pairs(q));
        let collection_poem = collection_poem(q);
        ranking.push(constant(named_collection(q), tier::NAMED_COLLECTION));
        ranking.push(constant(collection_poem.clone(), tier::NAMED_COLLECTION));
        let mut verbatim_group = vec![phrase(q, TEXT_FIELDS), collection_poem];
        verbatim_group.extend(respaced_phrases(q));
        let asked_for_poet = asked && topic.is_none();
        let names_a_poet = word_count(q) >= WHOLE_POET_NAME_MIN_WORDS;
        if asked_for_poet && names_a_poet {
            ranking.push(constant(
                json!({ "match_phrase": { POET_NAME_FORMS: q } }),
                tier::WHOLE_POET_NAME,
            ));
            verbatim_group.push(json!({ "match_phrase": { POET_NAME_FORMS: q } }));
        } else if topic.is_none() {
            if asked_for_poet {
                ranking.push(constant(
                    json!({ "match_phrase": { POET_NAME_FORMS: q } }),
                    tier::WORD_OF_POET_NAME,
                ));
                ranking.push(constant(
                    json!({ "bool": {
                        "must": { "match_phrase": { POET_NAME_FORMS: q } },
                        "filter": { "range": { POET_POEMS_COUNT: { "gte": ONE_WORD_POET_MIN_POEMS } } },
                    } }),
                    tier::WHOLE_POET_NAME,
                ));
            }
            let whole_name = json!({ "term": { POET_WHOLE_NAME: q } });
            ranking.push(if names_a_poet {
                constant(whole_name, tier::WHOLE_POET_NAME)
            } else {
                constant(
                    json!({ "bool": {
                        "must": whole_name,
                        "filter": { "range": { POET_POEMS_COUNT: { "gte": ONE_WORD_POET_MIN_POEMS } } },
                    } }),
                    tier::WHOLE_POET_NAME,
                )
            });
            verbatim_group.push(json!({ "term": { POET_WHOLE_NAME: q } }));
        }
        let should = if verbatim {
            vec![verbatim_first(
                json!({ "bool": {
                    "should": verbatim_group,
                    "minimum_should_match": 1,
                } }),
                json!({ "bool": { "should": ranking } }),
            )]
        } else {
            ranking
        };
        let ranked = json!({ "bool": {
            "filter": gate,
            "should": should,
        } });
        let mut functions = Vec::new();
        if favor_classical {
            functions.push(classical_era_function());
        }
        if let Some(function) = typed_hamza_function(q).filter(|_| !verbatim) {
            functions.push(function);
        }
        if !verbatim {
            functions.push(alternate_reading_function());
            functions.push(popularity_function());
        }
        scored(ranked, functions)
    };

    let browse_sort = if favor_classical {
        json!([{ "_score": "desc" }, { "id": "desc" }])
    } else {
        json!([{ "id": "desc" }])
    };

    let mut request = body(
        params.offset,
        params.page_size,
        ES_MAX_RESULT_WINDOW,
        query,
        Some(if has_text {
            json!([{ "_score": "desc" }, { "id": "asc" }])
        } else {
            browse_sort
        }),
        has_text.then(|| poem_highlight(q, params.exact)),
    );
    if let (true, Some(map)) = (has_text, request.as_object_mut()) {
        map.insert("collapse".into(), json!({ "field": "primaryId" }));
        map.insert(
            "aggs".into(),
            json!({ "poems": { "cardinality": {
                "field": "primaryId",
                "precision_threshold": ES_MAX_RESULT_WINDOW,
            } } }),
        );
    }
    request
}

fn poem_highlight(q: &str, exact: bool) -> Value {
    const TYPED: [&str; 3] = ["content", "content.stemmed", "content.hamza"];
    let (matched, marked): (&[&str], Value) = if exact {
        (
            &TYPED,
            json!({ "match_phrase": { "content.hamza": { "query": q } } }),
        )
    } else if q.contains(STANDALONE_HAMZA) {
        (
            &TYPED,
            json!({ "match": { "content.hamza": { "query": q } } }),
        )
    } else {
        let mut marking = vec![
            json!({ "match_phrase": { "content": q } }),
            json!({ "match_phrase": { "content.stemmed": q } }),
            json!({ "match": { "content": { "query": q, "operator": "and" } } }),
            json!({ "match": { "content.stemmed": { "query": q, "operator": "and" } } }),
            json!({ "match": { "content.stemmed": q } }),
        ];
        marking.extend(PARTICLE_SPACINGS.iter().map(|analyzer| {
            json!({ "match_phrase": { "content": { "query": q, "analyzer": analyzer } } })
        }));
        (
            &["content", "content.stemmed"],
            json!({ "bool": { "should": marking } }),
        )
    };
    let mut hl = highlight(0, None, "content", matched);
    if let Some(map) = hl.as_object_mut() {
        map.insert("highlight_query".into(), marked);
    }
    hl
}

fn phrase(q: &str, fields: [&str; 2]) -> Value {
    json!({ "multi_match": { "query": q, "type": "phrase", "fields": fields } })
}

fn verbatim_first(verbatim: Value, ladder: Value) -> Value {
    json!({ "dis_max": {
        "queries": [
            verbatim_by_era(verbatim),
            scored(
                ladder,
                vec![alternate_reading_function(), popularity_function()],
            ),
        ],
        "tie_breaker": VERBATIM_TIE_BREAKER,
    } })
}

fn verbatim_by_era(verbatim: Value) -> Value {
    let later_eras = VERBATIM_FLOOR + VERBATIM_ERA_STEP;
    let mut weight = later_eras;
    let mut functions: Vec<Value> = CLASSICAL_ERA_SLUGS
        .iter()
        .rev()
        .map(|slug| {
            weight += VERBATIM_ERA_STEP;
            json!({ "filter": { "term": { "eraSlug": slug } }, "weight": weight })
        })
        .collect();
    functions.reverse();
    functions.push(json!({ "filter": { "match_all": {} }, "weight": later_eras }));
    json!({ "function_score": {
        "query": { "constant_score": { "filter": verbatim } },
        "functions": functions,
        "score_mode": "first",
        "boost_mode": "replace",
    } })
}

fn classical_era_function() -> Value {
    json!({
        "filter": { "terms": { "eraSlug": CLASSICAL_ERA_SLUGS } },
        "weight": CLASSICAL_ERA_WEIGHT,
    })
}

fn alternate_reading_function() -> Value {
    json!({
        "filter": { "term": { "isPrimary": false } },
        "weight": ALTERNATE_READING_WEIGHT,
    })
}

fn popularity_function() -> Value {
    json!({
        "filter": { "exists": { "field": VIEWERS } },
        "script_score": { "script": {
            "source": "double v = doc[params.field].value; return 1 + params.weight * v / (v + params.pivot);",
            "params": { "field": VIEWERS, "weight": POPULARITY_WEIGHT, "pivot": POPULARITY_PIVOT },
        } },
    })
}

pub(crate) fn hamza_words(q: &str) -> Vec<&str> {
    q.split_whitespace()
        .filter(|word| word.contains(HAMZA_FORMS))
        .collect()
}

fn typed_hamza_function(q: &str) -> Option<Value> {
    let words = hamza_words(q);
    (!words.is_empty()).then(|| {
        json!({
            "filter": { "bool": {
                "should": [
                    { "multi_match": {
                        "query": words.join(" "),
                        "fields": SPELLED_FIELDS,
                        "type": "cross_fields",
                        "operator": "and",
                    } },
                    { "match_phrase": { POET_NAME_FORMS: q } },
                ],
                "minimum_should_match": 1,
            } },
            "weight": TYPED_HAMZA_WEIGHT,
        })
    })
}

fn scored(query: Value, functions: Vec<Value>) -> Value {
    json!({ "function_score": {
        "query": query,
        "functions": functions,
        "score_mode": "multiply",
        "boost_mode": "multiply",
    } })
}

pub(crate) fn folded(word: &str) -> String {
    word.chars()
        .filter(|c| {
            !matches!(c, '\u{0610}'..='\u{061A}' | '\u{064B}'..='\u{065F}' | '\u{06D6}'..='\u{06ED}' | '\u{0640}' | '\u{0670}')
        })
        .map(|c| match c {
            'أ' | 'إ' | 'آ' | 'ٱ' => 'ا',
            'ة' => 'ه',
            'ى' => 'ي',
            other => other,
        })
        .collect()
}

pub(crate) fn without_request_words(q: &str) -> String {
    let mut words: Vec<&str> = q.split_whitespace().collect();
    while words.len() > 1
        && words
            .first()
            .is_some_and(|word| LEADING_REQUEST_WORDS.contains(&folded(word).as_str()))
    {
        words.remove(0);
    }
    if words.len() > 1 {
        words.retain(|word| folded(word) != REQUEST_WORD_ANYWHERE);
    }
    words.join(" ")
}

pub(crate) fn asked_topic(q: &str) -> Option<&str> {
    let (first, topic) = q.split_once(' ')?;
    (folded(first) == ABOUT_WORD_AFTER_A_REQUEST_WORD).then_some(topic)
}

pub(crate) fn word_count(q: &str) -> usize {
    q.split_whitespace()
        .filter(|word| word.chars().any(char::is_alphanumeric))
        .count()
}

fn poet_query(q: &str, exact: bool, era_slugs: &[String]) -> Value {
    let filters = term_filters(&[("eraSlug", era_slugs)]);
    if q.is_empty() {
        json!({ "bool": { "must": [{ "match_all": {} }], "filter": filters } })
    } else if exact {
        json!({ "bool": {
            "must": [{ "multi_match": { "query": q, "type": "phrase", "fields": ["name", "nickname"] } }],
            "filter": filters,
        } })
    } else {
        let searched = without_request_words(q);
        let q = searched.as_str();
        let mut gate = filters;
        gate.push(json!({ "bool": {
            "should": [
                { "multi_match": {
                    "query": q,
                    "type": "cross_fields",
                    "operator": "and",
                    "fields": ["name.autocomplete", "name.stemmed", "nickname.autocomplete", "nickname.stemmed"],
                } },
                { "match": { "name": {
                    "query": q,
                    "operator": "and",
                    "fuzziness": NAME_FUZZINESS,
                    "prefix_length": if word_count(q) >= FIRST_LETTER_TYPO_MIN_WORDS { 0 } else { 1 },
                } } },
                { "term": { "name.compact": q } },
            ],
            "minimum_should_match": 1,
        } }));
        json!({ "function_score": {
            "query": { "bool": {
                "should": [
                    { "term": { "name.exact": { "value": q, "boost": poet_boost::EXACT } } },
                    { "term": { "name.compact": { "value": q, "boost": poet_boost::EXACT } } },
                    { "match_phrase": { "name": { "query": q, "boost": poet_boost::PHRASE } } },
                    { "match": { "name.autocomplete": { "query": q, "boost": poet_boost::PREFIX } } },
                    { "match": { "name.stemmed": { "query": q, "boost": poet_boost::STEMMED } } },
                    { "match": { "name": {
                        "query": q,
                        "fuzziness": NAME_FUZZINESS,
                        "fuzzy_rewrite": SIMILARITY_ONLY_REWRITE,
                        "boost": poet_boost::FUZZY,
                    } } },
                    { "match_phrase": { "nickname": { "query": q, "boost": poet_boost::PHRASE } } },
                    { "match": { "nickname.autocomplete": { "query": q, "boost": poet_boost::PREFIX } } },
                    { "match": { "nickname.stemmed": { "query": q, "boost": poet_boost::STEMMED } } },
                ],
                "minimum_should_match": 1,
                "filter": gate,
            } },
            "field_value_factor": {
                "field": "poemsCount",
                "modifier": "log2p",
                "factor": POET_POPULARITY_FACTOR,
                "missing": 0,
            },
            "boost_mode": "multiply",
        } })
    }
}

pub fn poet_search_body(params: &PoetSearchParams) -> Value {
    let sort = if params.q.is_empty() {
        json!([{ "id": "desc" }])
    } else {
        json!([{ "_score": "desc" }, { "poemsCount": "desc" }, { "nameSort": "asc" }, { "id": "asc" }])
    };
    body(
        params.offset,
        params.page_size,
        ES_MAX_RESULT_WINDOW,
        poet_query(&params.q, params.exact, &params.era_slugs),
        Some(sort),
        None,
    )
}

pub fn poet_list_body(params: &PoetListParams) -> Value {
    let has_text = !params.q.is_empty();
    let (larger, smaller) = if params.cursor.as_ref().is_some_and(Cursor::is_before) {
        ("asc", "desc")
    } else {
        ("desc", "asc")
    };
    let mut sort = vec![
        json!({ "poemsCount": larger }),
        json!({ "nameSort": smaller }),
        json!({ "id": smaller }),
    ];
    if has_text {
        sort.insert(0, json!({ "_score": larger }));
    }
    let mut map = Map::new();
    map.insert("size".into(), json!(params.page_size.saturating_add(1)));
    map.insert("track_total_hits".into(), json!(true));
    map.insert(
        "query".into(),
        poet_query(&params.q, false, &params.era_slugs),
    );
    map.insert("sort".into(), Value::Array(sort));
    if let Some(cursor) = &params.cursor {
        let key = cursor.key();
        let mut after = vec![json!(key.poems_count), json!(key.name_sort), json!(key.id)];
        if let Some(score) = key.score {
            after.insert(0, json!(score));
        }
        map.insert("search_after".into(), Value::Array(after));
    }
    Value::Object(map)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::SEARCH_POEMS_PER_PAGE;
    use crate::domain::search::PoetPosition;

    #[test]
    fn request_words_before_the_searched_words_are_dropped() {
        assert_eq!(without_request_words("قصيدة الخيل والليل"), "الخيل والليل");
        assert_eq!(without_request_words("قَصِيدَةُ بانت سعاد"), "بانت سعاد");
        assert_eq!(without_request_words("ابيات شعر عن الام"), "عن الام");
        assert_eq!(
            without_request_words("قصيدة الايدي الماهرة للشاعر عبد العزيز عتيق"),
            "الايدي الماهرة عبد العزيز عتيق"
        );
    }

    #[test]
    fn a_collection_word_is_searched_not_dropped() {
        assert_eq!(
            without_request_words("معلقة امرئ القيس"),
            "معلقة امرئ القيس"
        );
    }

    #[test]
    fn a_request_word_stays_when_it_is_the_whole_query_or_inside_the_words() {
        assert_eq!(without_request_words("قصيدة"), "قصيدة");
        assert_eq!(without_request_words("شعر ديوان"), "ديوان");
        assert_eq!(without_request_words("ألا ليت شعري"), "ألا ليت شعري");
        assert_eq!(without_request_words("الخيل قصيدة"), "الخيل قصيدة");
    }

    #[test]
    fn the_word_about_after_a_request_word_leaves_only_the_subject() {
        assert_eq!(asked_topic("عن الام"), Some("الام"));
        assert_eq!(asked_topic("عَنِ الوطن الغالي"), Some("الوطن الغالي"));
        assert_eq!(asked_topic("عن"), None);
        assert_eq!(asked_topic("الام عن"), None);
        let asked = poem_search_body(&poems("قصيدة عن الأم", 0, false));
        assert!(!asked.to_string().contains("عن"));
        let typed = poem_search_body(&poems("عن الأم", 0, false));
        assert!(typed.to_string().contains("عن الأم"));
    }

    #[test]
    fn word_pairs_need_six_words_and_all_but_two_of_the_pairs() {
        assert_eq!(word_pairs("قفا نبك من ذكرى حبيب"), None);
        assert_eq!(word_pairs("قفا نبك ... من ذكرى حبيب ؟"), None);
        for (q, pairs, found) in [
            ("قفا نبك من ذكرى حبيب ومنزل", 5, 3),
            ("قفا نبك من ذكرى حبيب ومنزل بسقط اللوى", 7, 5),
        ] {
            let clause = word_pairs(q).unwrap_or_default();
            assert_eq!(
                clause["bool"]["should"].as_array().map(Vec::len),
                Some(pairs),
                "{q}"
            );
            assert_eq!(clause["bool"]["minimum_should_match"], found, "{q}");
        }
    }

    #[test]
    fn an_exact_search_keeps_its_request_words() {
        let body = poem_search_body(&poems("قصيدة الخيل والليل", 0, true));
        assert!(body.to_string().contains("قصيدة الخيل والليل"));
        let ranked = poem_search_body(&poems("قصيدة الخيل والليل", 0, false));
        assert!(!ranked.to_string().contains("قصيدة"));
    }

    fn poems(q: &str, offset: u32, exact: bool) -> PoemSearchParams {
        PoemSearchParams {
            q: q.into(),
            offset,
            exact,
            ..PoemSearchParams::default()
        }
    }

    fn every_name_in(value: &Value, names: &mut std::collections::BTreeSet<String>) {
        match value {
            Value::Object(map) => {
                for (key, inner) in map {
                    names.insert(key.clone());
                    every_name_in(inner, names);
                }
            }
            Value::Array(items) => {
                for item in items {
                    every_name_in(item, names);
                }
            }
            Value::String(text) => {
                names.insert(text.clone());
            }
            Value::Null | Value::Bool(_) | Value::Number(_) => {}
        }
    }

    fn searchable_or_sortable(properties: &Value) -> Vec<String> {
        let mut found = Vec::new();
        for (name, field) in properties.as_object().expect("properties") {
            let mut paths = vec![(name.clone(), field)];
            if let Some(subfields) = field["fields"].as_object() {
                paths.extend(
                    subfields
                        .iter()
                        .map(|(sub, spec)| (format!("{name}.{sub}"), spec)),
                );
            }
            for (path, spec) in paths {
                let searchable = spec["index"] != false;
                let sortable = spec["type"] != "text" && spec["doc_values"] != false;
                if searchable || sortable {
                    found.push(path);
                }
            }
        }
        found
    }

    #[test]
    fn every_field_the_indices_can_search_or_sort_is_one_a_search_reads() {
        let every_facet = |q: &str, era: bool| PoemSearchParams {
            q: q.into(),
            offset: 0,
            page_size: SEARCH_POEMS_PER_PAGE,
            poet_slugs: vec!["yoFB".into()],
            era_slugs: if era { vec!["abbasi".into()] } else { vec![] },
            meter_slugs: vec!["altawil".into()],
            theme_slugs: vec!["alnasib".into()],
            rhyme_slugs: vec!["meem".into()],
            poem_type_slugs: vec!["amudi".into()],
            collection_slugs: vec!["almuallaqat".into()],
            exact: false,
        };
        let mut bodies = Vec::new();
        for q in ["حب", "قفا نبك من", "ماء"] {
            bodies.push(poem_search_body(&poems(q, 0, false)));
            bodies.push(poem_search_body(&poems(q, 0, true)));
        }
        for (q, era) in [("", false), ("", true), ("حب", false)] {
            bodies.push(poem_search_body(&every_facet(q, era)));
        }
        for (q, exact) in [("", false), ("المتنبي", false), ("المتنبي", true)] {
            bodies.push(poet_search_body(&PoetSearchParams {
                q: q.into(),
                exact,
                era_slugs: vec!["abbasi".into()],
                ..PoetSearchParams::default()
            }));
        }
        bodies.push(poet_list_body(&PoetListParams::default()));
        let mut read = std::collections::BTreeSet::new();
        for body in &bodies {
            every_name_in(body, &mut read);
        }

        let schema = qafiyah_elasticsearch::load();
        let unread: Vec<String> = [("poems", &schema.poems), ("poets", &schema.poets)]
            .into_iter()
            .flat_map(|(index, definition)| {
                searchable_or_sortable(&definition["mappings"]["properties"])
                    .into_iter()
                    .filter(|path| !read.contains(path))
                    .map(move |path| format!("{index}: {path}"))
            })
            .collect();

        assert!(
            unread.is_empty(),
            "indexed or given doc values but read by no search: {unread:?}"
        );
    }

    #[test]
    fn a_search_page_starts_at_its_offset() {
        let body = poem_search_body(&poems("x", 9980, false));
        assert_eq!(
            (body["from"].clone(), body["size"].clone()),
            (json!(9980), json!(20))
        );
        let poets = poet_search_body(&PoetSearchParams {
            offset: 40,
            ..PoetSearchParams::default()
        });
        assert_eq!(poets["from"], 40);
    }

    fn position(score: Option<f64>) -> PoetPosition {
        PoetPosition {
            score,
            poems_count: 12,
            name_sort: "احمد".into(),
            id: 7,
        }
    }

    #[test]
    fn the_poet_list_asks_for_one_extra_poet_and_counts_them_all() {
        let body = poet_list_body(&PoetListParams::default());
        assert_eq!(body["size"], 31);
        assert_eq!(body["track_total_hits"], true);
        assert!(body.get("from").is_none());
        assert!(body.get("search_after").is_none());
    }

    #[test]
    fn a_poet_list_cursor_continues_after_its_poet_in_either_direction() {
        let after = poet_list_body(&PoetListParams {
            cursor: Some(Cursor::After(position(None))),
            ..PoetListParams::default()
        });
        assert_eq!(after["search_after"], json!([12, "احمد", 7]));
        assert_eq!(
            after["sort"],
            json!([{ "poemsCount": "desc" }, { "nameSort": "asc" }, { "id": "asc" }])
        );
        let before = poet_list_body(&PoetListParams {
            q: "احمد".into(),
            cursor: Some(Cursor::Before(position(Some(2.5)))),
            ..PoetListParams::default()
        });
        assert_eq!(before["search_after"], json!([2.5, 12, "احمد", 7]));
        assert_eq!(
            before["sort"],
            json!([{ "_score": "asc" }, { "poemsCount": "asc" }, { "nameSort": "desc" }, { "id": "desc" }])
        );
    }
}
