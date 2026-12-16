use qafiyah_search::PoetFields;
use tantivy::query::{AllQuery, ConstScoreQuery};

use super::poems::with_filter;
use super::query::{
    Builder, Clause, Factor, Words, all, any, best_of, filtered, one_of, scored, tier,
};
use super::rules::{
    FIRST_LETTER_TYPO_MIN_WORDS, POET_POPULARITY_FACTOR, poet_boost, without_request_words,
    word_count,
};

const FUZZY_LOW: usize = 4;

const FUZZY_HIGH: usize = 7;

pub(crate) fn poet_query(
    b: &Builder<'_>,
    f: &PoetFields,
    query: &str,
    is_exact: bool,
    eras: &[String],
    searches_english: bool,
) -> Clause {
    let arabic = arabic_query(b, f, query, is_exact, eras);
    if !searches_english || query.is_empty() {
        return arabic;
    }
    any(vec![arabic, english_query(b, f, query, is_exact, eras)])
}

fn era_filters(f: &PoetFields, eras: &[String]) -> Vec<Clause> {
    if eras.is_empty() {
        Vec::new()
    } else {
        vec![one_of(f.era_slug, eras)]
    }
}

fn english_query(
    b: &Builder<'_>,
    f: &PoetFields,
    query: &str,
    exact: bool,
    eras: &[String],
) -> Clause {
    let filters = era_filters(f, eras);
    if exact {
        return with_filter(
            best_of(
                vec![
                    b.phrase(f.name_en, query, 1.0),
                    b.phrase(f.nickname_en, query, 1.0),
                ],
                0.0,
            ),
            filters,
        );
    }
    let mut gate = filters;
    gate.push(b.cross_groups(
        &[&[f.name_en_autocomplete], &[f.name_en, f.nickname_en]],
        query,
        Words::All,
    ));
    let should = vec![
        b.phrase(f.name_en, query, tier(poet_boost::PHRASE)),
        b.match_words(
            f.name_en_autocomplete,
            query,
            Words::Any,
            tier(poet_boost::PREFIX),
        ),
        b.match_words(f.name_en, query, Words::Any, tier(poet_boost::STEMMED)),
        b.phrase(f.nickname_en, query, tier(poet_boost::PHRASE)),
        b.match_words(f.nickname_en, query, Words::Any, tier(poet_boost::STEMMED)),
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
    b: &Builder<'_>,
    f: &PoetFields,
    query: &str,
    exact: bool,
    eras: &[String],
) -> Clause {
    let filters = era_filters(f, eras);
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
                    b.phrase(f.name, query, 1.0),
                    b.phrase(f.nickname, query, 1.0),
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
        b.cross_groups(
            &[
                &[f.name_autocomplete, f.nickname_autocomplete],
                &[f.name_stemmed, f.nickname_stemmed],
            ],
            query,
            Words::All,
        ),
        b.fuzzy_all(f.name, query, FUZZY_LOW, FUZZY_HIGH, prefix_letters),
        b.whole(f.name_compact, query, 1.0),
    ]));
    let should = vec![
        b.whole(f.name_exact, query, tier(poet_boost::EXACT)),
        b.whole(f.name_compact, query, tier(poet_boost::EXACT)),
        b.phrase(f.name, query, tier(poet_boost::PHRASE)),
        b.match_words(
            f.name_autocomplete,
            query,
            Words::Any,
            tier(poet_boost::PREFIX),
        ),
        b.match_words(f.name_stemmed, query, Words::Any, tier(poet_boost::STEMMED)),
        b.fuzzy_scored(
            f.name,
            query,
            FUZZY_LOW,
            FUZZY_HIGH,
            tier(poet_boost::FUZZY),
        ),
        b.phrase(f.nickname, query, tier(poet_boost::PHRASE)),
        b.match_words(
            f.nickname_autocomplete,
            query,
            Words::Any,
            tier(poet_boost::PREFIX),
        ),
        b.match_words(
            f.nickname_stemmed,
            query,
            Words::Any,
            tier(poet_boost::STEMMED),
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
