use qafiyah_search::PoetFields;
use tantivy::query::{AllQuery, ConstScoreQuery};

use super::poems::with_filter;
use super::query::{
    Clause, Factor, QueryBuilder, Words, all, any, best_of, filtered, one_of, scored, tier_score,
};
use super::rules::{
    FIRST_LETTER_TYPO_MIN_WORDS, POET_POPULARITY_FACTOR, poet_boost, without_request_words,
    word_count,
};

const FUZZY_LOW: usize = 4;

const FUZZY_HIGH: usize = 7;

pub(crate) fn poet_query(
    builder: &QueryBuilder<'_>,
    fields: &PoetFields,
    query: &str,
    is_exact: bool,
    eras: &[String],
    searches_english: bool,
) -> Clause {
    let arabic = arabic_query(builder, fields, query, is_exact, eras);
    if !searches_english || query.is_empty() {
        return arabic;
    }
    any(vec![
        arabic,
        english_query(builder, fields, query, is_exact, eras),
    ])
}

fn era_filters(fields: &PoetFields, eras: &[String]) -> Vec<Clause> {
    if eras.is_empty() {
        Vec::new()
    } else {
        vec![one_of(fields.era_slug, eras)]
    }
}

fn english_query(
    builder: &QueryBuilder<'_>,
    fields: &PoetFields,
    query: &str,
    exact: bool,
    eras: &[String],
) -> Clause {
    let filters = era_filters(fields, eras);
    if exact {
        return with_filter(
            best_of(
                vec![
                    builder.phrase(fields.name_en, query, 1.0),
                    builder.phrase(fields.nickname_en, query, 1.0),
                ],
                0.0,
            ),
            filters,
        );
    }
    let mut gate = filters;
    gate.push(builder.cross_groups(
        &[
            &[fields.name_en_autocomplete],
            &[fields.name_en, fields.nickname_en],
        ],
        query,
        Words::All,
    ));
    let should = vec![
        builder.phrase(fields.name_en, query, tier_score(poet_boost::PHRASE)),
        builder.match_words(
            fields.name_en_autocomplete,
            query,
            Words::Any,
            tier_score(poet_boost::PREFIX),
        ),
        builder.match_words(
            fields.name_en,
            query,
            Words::Any,
            tier_score(poet_boost::STEMMED),
        ),
        builder.phrase(fields.nickname_en, query, tier_score(poet_boost::PHRASE)),
        builder.match_words(
            fields.nickname_en,
            query,
            Words::Any,
            tier_score(poet_boost::STEMMED),
        ),
    ];
    scored(
        all(vec![filtered(gate, Vec::new()), any(should)]),
        vec![Factor::PoetPopularity {
            factor: POET_POPULARITY_FACTOR,
        }],
        Vec::new(),
    )
}

fn arabic_query(
    builder: &QueryBuilder<'_>,
    fields: &PoetFields,
    query: &str,
    exact: bool,
    eras: &[String],
) -> Clause {
    let filters = era_filters(fields, eras);
    if query.is_empty() {
        return with_filter(
            Box::new(ConstScoreQuery::new(Box::new(AllQuery), 1.0)),
            filters,
        );
    }
    if exact {
        return with_filter(
            best_of(
                vec![
                    builder.phrase(fields.name, query, 1.0),
                    builder.phrase(fields.nickname, query, 1.0),
                ],
                0.0,
            ),
            filters,
        );
    }
    let searched = without_request_words(query);
    let query = searched.as_str();
    let mut gate = filters;
    let prefix_letters = if word_count(query) >= FIRST_LETTER_TYPO_MIN_WORDS {
        0
    } else {
        1
    };
    gate.push(any(vec![
        builder.cross_groups(
            &[
                &[fields.name_autocomplete, fields.nickname_autocomplete],
                &[fields.name_stemmed, fields.nickname_stemmed],
            ],
            query,
            Words::All,
        ),
        builder.fuzzy_all(fields.name, query, FUZZY_LOW, FUZZY_HIGH, prefix_letters),
        builder.whole_value(fields.name_compact, query, 1.0),
    ]));
    let should = vec![
        builder.whole_value(fields.name_exact, query, tier_score(poet_boost::EXACT)),
        builder.whole_value(fields.name_compact, query, tier_score(poet_boost::EXACT)),
        builder.phrase(fields.name, query, tier_score(poet_boost::PHRASE)),
        builder.match_words(
            fields.name_autocomplete,
            query,
            Words::Any,
            tier_score(poet_boost::PREFIX),
        ),
        builder.match_words(
            fields.name_stemmed,
            query,
            Words::Any,
            tier_score(poet_boost::STEMMED),
        ),
        builder.fuzzy_scored(
            fields.name,
            query,
            FUZZY_LOW,
            FUZZY_HIGH,
            tier_score(poet_boost::FUZZY),
        ),
        builder.phrase(fields.nickname, query, tier_score(poet_boost::PHRASE)),
        builder.match_words(
            fields.nickname_autocomplete,
            query,
            Words::Any,
            tier_score(poet_boost::PREFIX),
        ),
        builder.match_words(
            fields.nickname_stemmed,
            query,
            Words::Any,
            tier_score(poet_boost::STEMMED),
        ),
    ];
    scored(
        all(vec![filtered(gate, Vec::new()), any(should)]),
        vec![Factor::PoetPopularity {
            factor: POET_POPULARITY_FACTOR,
        }],
        Vec::new(),
    )
}
