use qafiyah_search::PoetFields;
use tantivy::query::{AllQuery, ConstScoreQuery};

use super::poems::with_filter;
use super::query::{
    Builder, Clause, Factor, Words, all, any, best_of, filtered, one_of, scored, tier,
};
use crate::es::query::{
    FIRST_LETTER_TYPO_MIN_WORDS, POET_POPULARITY_FACTOR, poet_boost, without_request_words,
    word_count,
};

const FUZZY_LOW: usize = 4;
const FUZZY_HIGH: usize = 7;

pub(crate) fn poet_query(
    b: &Builder<'_>,
    f: &PoetFields,
    q: &str,
    exact: bool,
    era_slugs: &[String],
) -> Clause {
    let filters: Vec<Clause> = if era_slugs.is_empty() {
        Vec::new()
    } else {
        vec![one_of(f.era_slug, era_slugs)]
    };
    if q.is_empty() {
        return with_filter(
            Box::new(ConstScoreQuery::new(Box::new(AllQuery), 1.0)),
            filters,
        );
    }
    if exact {
        return with_filter(
            best_of(
                vec![b.phrase(f.name, q, 1.0), b.phrase(f.nickname, q, 1.0)],
                0.0,
            ),
            filters,
        );
    }
    let searched = without_request_words(q);
    let q = searched.as_str();
    let mut gate = filters;
    let prefix_letters = if word_count(q) >= FIRST_LETTER_TYPO_MIN_WORDS {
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
            q,
            Words::All,
        ),
        b.fuzzy_all(f.name, q, FUZZY_LOW, FUZZY_HIGH, prefix_letters),
        b.whole(f.name_compact, q, 1.0),
    ]));
    let should = vec![
        b.whole(f.name_exact, q, tier(poet_boost::EXACT)),
        b.whole(f.name_compact, q, tier(poet_boost::EXACT)),
        b.phrase(f.name, q, tier(poet_boost::PHRASE)),
        b.match_words(f.name_autocomplete, q, Words::Any, tier(poet_boost::PREFIX)),
        b.match_words(f.name_stemmed, q, Words::Any, tier(poet_boost::STEMMED)),
        b.fuzzy_scored(f.name, q, FUZZY_LOW, FUZZY_HIGH, tier(poet_boost::FUZZY)),
        b.phrase(f.nickname, q, tier(poet_boost::PHRASE)),
        b.match_words(
            f.nickname_autocomplete,
            q,
            Words::Any,
            tier(poet_boost::PREFIX),
        ),
        b.match_words(f.nickname_stemmed, q, Words::Any, tier(poet_boost::STEMMED)),
    ];
    scored(
        all(vec![filtered(gate, Vec::new()), any(should)]),
        vec![Factor::PoetPopularity {
            factor: POET_POPULARITY_FACTOR,
        }],
        Vec::new(),
    )
}
