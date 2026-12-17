use std::ops::Bound;

use qafiyah_search::{Analyzer, ENGLISH_LOCALE, PoemFields, TextField};
use tantivy::Term;
use tantivy::query::{BooleanQuery, ConstScoreQuery, Occur, RangeQuery, TermQuery};
use tantivy::schema::IndexRecordOption;

use super::highlight::Mark;
use super::query::{
    ByEra, Clause, Factor, QueryBuilder, Words, all, any, at_least, best_of, boxed, constant,
    filtered, one_of, scored, tier_score,
};
use super::rules::{
    ALL_BUT_ONE, CLASSICAL_ERA_WEIGHT, FUZZY_WORD_MIN_LETTERS, NAMED_COLLECTION_AND_POET_WORDS,
    NAMED_COLLECTION_WORDS, ONE_WORD_POET_MIN_POEM_COUNT, POPULARITY_PIVOT, POPULARITY_WEIGHT,
    RECALL_FLOOR, RESPACED_SHARE, STANDALONE_HAMZA, TYPED_HAMZA_WEIGHT, VARIANT_WEIGHT,
    VERBATIM_ERA_STEP, VERBATIM_FLOOR, VERBATIM_MIN_WORDS, VERBATIM_TIE_BREAKER,
    WHOLE_POET_NAME_MIN_WORDS, WORD_PAIRS_MIN_WORDS, WORD_PAIRS_ONE_WRONG_WORD_BREAKS, folded,
    hamza_words, tier, topic_after_about_word, without_request_words, word_count,
};
use crate::features::search::types::PoemSearchParams;

const SPACINGS: [Analyzer; 2] = [Analyzer::ParticlesSplit, Analyzer::ParticlesJoined];

struct PoemFieldSpec {
    normalized: TextField,
    stemmed: TextField,
    poet_normalized: Option<(TextField, TextField)>,
    weight: i64,
    whole_title: Option<(TextField, TextField)>,
}

pub(crate) struct PoemQueryPlan {
    pub query: Clause,
    pub has_text: bool,
    pub favor_classical: bool,
    pub marks: Vec<Mark>,
}

pub(crate) struct PoemQuery<'a> {
    pub builder: &'a QueryBuilder<'a>,
    pub fields: &'a PoemFields,
}

impl PoemQuery<'_> {
    fn specs(&self) -> [PoemFieldSpec; 2] {
        let fields = self.fields;
        [
            PoemFieldSpec {
                normalized: fields.title,
                stemmed: fields.title_stemmed,
                poet_normalized: None,
                weight: 4,
                whole_title: Some((fields.title_exact, fields.title_hamza_spelled)),
            },
            PoemFieldSpec {
                normalized: fields.content,
                stemmed: fields.content_stemmed,
                poet_normalized: Some((fields.poet_name, fields.poet_name_stemmed)),
                weight: 1,
                whole_title: None,
            },
        ]
    }

    fn poet_with_many_poems(&self) -> Clause {
        Box::new(RangeQuery::new(
            Bound::Included(Term::from_field_i64(
                self.fields.poet_poem_count,
                ONE_WORD_POET_MIN_POEM_COUNT,
            )),
            Bound::Unbounded,
        ))
    }

    fn respaced_phrases(&self, query: &str) -> Vec<Clause> {
        SPACINGS
            .iter()
            .map(|analyzer| {
                best_of(
                    vec![
                        self.builder
                            .phrase_as(self.fields.title, *analyzer, query, 1.0),
                        self.builder
                            .phrase_as(self.fields.content, *analyzer, query, 1.0),
                    ],
                    0.0,
                )
            })
            .collect()
    }

    fn respaced_phrase_in(&self, field: TextField, query: &str, boost: f64) -> Vec<Clause> {
        SPACINGS
            .iter()
            .map(|analyzer| self.builder.phrase_as(field, *analyzer, query, boost))
            .collect()
    }

    fn phrase_in_any_spacing(&self, field: TextField, query: &str, boost: i64) -> Clause {
        let mut spacings = vec![self.builder.phrase(field, query, tier_score(boost))];
        spacings.extend(self.respaced_phrase_in(field, query, tier_score(boost / RESPACED_SHARE)));
        best_of(spacings, 0.0)
    }

    fn text_phrase(&self, query: &str) -> Clause {
        best_of(
            vec![
                self.builder.phrase(self.fields.title, query, 1.0),
                self.builder.phrase(self.fields.content, query, 1.0),
            ],
            0.0,
        )
    }

    fn word_pairs(&self, query: &str) -> Option<Clause> {
        let words: Vec<&str> = query
            .split_whitespace()
            .filter(|word| word.chars().any(char::is_alphanumeric))
            .collect();
        (words.len() >= WORD_PAIRS_MIN_WORDS).then(|| {
            let pairs: Vec<Clause> = words
                .windows(2)
                .map(|pair| {
                    constant(
                        self.builder
                            .phrase(self.fields.content, &pair.join(" "), 1.0),
                        tier::WORD_PAIR,
                    )
                })
                .collect();
            let found = pairs.len().saturating_sub(WORD_PAIRS_ONE_WRONG_WORD_BREAKS);
            at_least(pairs, found)
        })
    }

    fn collection_poem(&self, query: &str) -> Clause {
        all(vec![
            self.builder
                .match_words(self.fields.collection_name_stemmed, query, Words::Any, 1.0),
            self.builder.match_words(
                self.fields.poet_name_name_normalized,
                query,
                Words::AtLeast(NAMED_COLLECTION_AND_POET_WORDS),
                1.0,
            ),
        ])
    }

    fn named_collection(&self, query: &str) -> Clause {
        all(vec![
            self.builder
                .match_words(self.fields.collection_name, query, Words::Any, 1.0),
            self.builder.cross_fields(
                &[self.fields.collection_name, self.fields.poet_name],
                query,
                Words::AtLeast(NAMED_COLLECTION_WORDS),
                1.0,
            ),
        ])
    }

    fn recall_gate(&self, query: &str) -> Clause {
        let fields = self.fields;
        let mut admitted = vec![
            self.builder.cross_fields(
                &[
                    fields.title_stemmed,
                    fields.content_stemmed,
                    fields.poet_name_stemmed,
                ],
                query,
                Words::AtLeast(RECALL_FLOOR),
                1.0,
            ),
            self.builder.cross_fields(
                &[fields.title, fields.content, fields.poet_name],
                query,
                Words::All,
                1.0,
            ),
            self.named_collection(query),
            self.collection_poem(query),
            self.builder
                .phrase(fields.poet_name_name_normalized, query, 1.0),
        ];
        admitted.extend(self.respaced_phrases(query));
        admitted.extend(self.word_pairs(query));
        any(admitted)
    }

    fn words_of(
        &self,
        spec: &PoemFieldSpec,
        stemmed: bool,
        query: &str,
        words: Words,
        boost: i64,
    ) -> Clause {
        let field = if stemmed {
            spec.stemmed
        } else {
            spec.normalized
        };
        match spec.poet_normalized {
            Some((poet, poet_stemmed)) => {
                let poet_field = if stemmed { poet_stemmed } else { poet };
                self.builder
                    .cross_fields(&[field, poet_field], query, words, tier_score(boost))
            }
            None => self
                .builder
                .match_words(field, query, words, tier_score(boost)),
        }
    }

    fn ranking_clauses(&self, query: &str, verbatim: bool) -> Vec<Clause> {
        let mut should = Vec::new();
        for spec in self.specs() {
            let weight = spec.weight;
            if let Some((exact, spelled)) = spec.whole_title {
                if verbatim {
                    should.push(self.builder.whole_value(
                        exact,
                        query,
                        tier_score(tier::WHOLE_TITLE.saturating_mul(weight)),
                    ));
                } else {
                    let typed = hamza_words(query);
                    let spelled_as_typed = (!typed.is_empty()).then(|| {
                        self.builder
                            .match_words(spelled, &typed.join(" "), Words::All, 1.0)
                    });
                    let titled = |found: Clause, spaced: Clause, boost: i64| {
                        let mut filter = vec![found, spaced];
                        if let Some(spelled) = &spelled_as_typed {
                            filter.push(spelled.box_clone());
                        }
                        constant(all(filter), boost)
                    };
                    let as_typed = self.builder.phrase(spec.normalized, query, 1.0);
                    let respaced = any(self.respaced_phrase_in(spec.normalized, query, 1.0));
                    let starts = self.builder.prefix(exact, query);
                    should.push(titled(
                        self.builder.whole_value(exact, query, 1.0),
                        as_typed.box_clone(),
                        tier::TITLE_EXACT,
                    ));
                    should.push(best_of(
                        vec![
                            titled(starts.box_clone(), as_typed, tier::TITLE_START),
                            titled(starts, respaced, tier::TITLE_START / RESPACED_SHARE),
                        ],
                        0.0,
                    ));
                }
            }
            should.push(self.phrase_in_any_spacing(
                spec.normalized,
                query,
                tier::NORMALIZED_PHRASE.saturating_mul(weight),
            ));
            should.push(
                self.builder
                    .phrase(spec.stemmed, query, tier_score(tier::STEM_PHRASE)),
            );
            should.push(self.words_of(
                &spec,
                false,
                query,
                Words::All,
                tier::NORMALIZED_ALL.saturating_mul(weight),
            ));
            should.push(self.words_of(&spec, true, query, Words::All, tier::STEM_ALL));
            should.push(self.words_of(
                &spec,
                false,
                query,
                Words::AtLeast(ALL_BUT_ONE),
                tier::NORMALIZED_MOST.saturating_mul(weight),
            ));
            should.push(self.builder.match_words(
                spec.stemmed,
                query,
                Words::Any,
                tier_score(tier::STEM_SOME),
            ));
        }
        should
    }

    fn typed_hamza(&self, query: &str) -> Option<(Clause, f64)> {
        let words = hamza_words(query);
        (!words.is_empty()).then(|| {
            (
                any(vec![
                    self.builder.cross_fields(
                        &[
                            self.fields.title_hamza_spelled,
                            self.fields.content_hamza_spelled,
                        ],
                        &words.join(" "),
                        Words::All,
                        1.0,
                    ),
                    self.builder
                        .phrase(self.fields.poet_name_name_normalized, query, 1.0),
                ]),
                TYPED_HAMZA_WEIGHT,
            )
        })
    }

    fn verbatim_first(&self, verbatim: Clause, ladder: Clause) -> Clause {
        best_of(
            vec![
                Box::new(ByEra {
                    inner: verbatim,
                    floor: VERBATIM_FLOOR,
                    step: VERBATIM_ERA_STEP,
                }),
                scored(
                    ladder,
                    vec![
                        Factor::Variant(VARIANT_WEIGHT),
                        Factor::Popularity {
                            weight: POPULARITY_WEIGHT,
                            pivot: POPULARITY_PIVOT,
                        },
                    ],
                    Vec::new(),
                ),
            ],
            VERBATIM_TIE_BREAKER,
        )
    }

    fn filters(&self, params: &PoemSearchParams) -> Vec<Clause> {
        let fields = self.fields;
        [
            (fields.poet_slug, &params.filters.poets),
            (fields.era_slug, &params.filters.eras),
            (fields.meter_slug, &params.filters.meters),
            (fields.theme_slug, &params.filters.themes),
            (fields.rhyme_slug, &params.filters.rhymes),
            (fields.poem_type_slug, &params.filters.poem_types),
            (fields.collection_slug, &params.filters.collections),
        ]
        .into_iter()
        .filter(|(_, values)| !values.is_empty())
        .map(|(field, values)| one_of(field, values))
        .collect()
    }

    fn marks(&self, query: &str, is_exact: bool) -> Vec<Mark> {
        let fields = self.fields;
        if is_exact {
            return vec![Mark::phrase(
                fields.content_hamza_kept,
                self.builder.tokens(Analyzer::HamzaKept, query),
            )];
        }
        if query.contains(STANDALONE_HAMZA) {
            return vec![Mark::any(
                fields.content_hamza_kept,
                self.builder.tokens(Analyzer::HamzaKept, query),
            )];
        }
        let normalized = self.builder.tokens(Analyzer::Normalized, query);
        let stemmed = self.builder.tokens(Analyzer::Stemmed, query);
        let mut marks = vec![
            Mark::phrase(fields.content, normalized.clone()),
            Mark::phrase(fields.content_stemmed, stemmed.clone()),
            Mark::every(fields.content, normalized),
            Mark::every(fields.content_stemmed, stemmed.clone()),
            Mark::any(fields.content_stemmed, stemmed),
        ];
        marks.extend(
            SPACINGS.iter().map(|analyzer| {
                Mark::phrase(fields.content, self.builder.tokens(*analyzer, query))
            }),
        );
        marks
    }

    fn english_clause(&self, query: &str, is_exact: bool) -> Clause {
        let fields = self.fields;
        if is_exact {
            return best_of(
                vec![
                    self.builder.phrase(fields.title_en, query, 1.0),
                    self.builder.phrase(fields.content_en, query, 1.0),
                ],
                0.0,
            );
        }
        let gate = vec![self.builder.cross_fields(
            &[fields.content_en, fields.title_en, fields.poet_name_en],
            query,
            Words::All,
            1.0,
        )];
        let ranking = vec![
            constant(
                self.builder.phrase(fields.title_en, query, 1.0),
                tier::TITLE_START,
            ),
            constant(
                self.builder.phrase(fields.poet_name_en, query, 1.0),
                tier::WORD_OF_POET_NAME,
            ),
            constant(
                self.builder.phrase(fields.content_en, query, 1.0),
                tier::NORMALIZED_PHRASE,
            ),
            self.builder
                .match_words(fields.title_en, query, Words::Any, 1.0),
            self.builder
                .match_words(fields.content_en, query, Words::Any, 1.0),
        ];
        scored(
            filtered(gate, ranking),
            vec![Factor::Popularity {
                weight: POPULARITY_WEIGHT,
                pivot: POPULARITY_PIVOT,
            }],
            Vec::new(),
        )
    }

    pub(crate) fn plan(&self, params: &PoemSearchParams) -> PoemQueryPlan {
        let has_text = !params.query.is_empty();
        let searched = if params.is_exact {
            params.query.clone()
        } else {
            without_request_words(&params.query)
        };
        let asked = searched != params.query;
        let topic = topic_after_about_word(&searched).filter(|_| asked);
        let text = topic.unwrap_or(searched.as_str());
        let filters = self.filters(params);
        let favor_classical = params.filters.eras.is_empty();
        let verbatim = word_count(text) >= VERBATIM_MIN_WORDS;
        let classical = Factor::ClassicalEra(CLASSICAL_ERA_WEIGHT);

        let query: Clause = if !has_text {
            let mut primaries = filters;
            primaries.push(Box::new(TermQuery::new(
                Term::from_field_bool(self.fields.is_primary, true),
                IndexRecordOption::Basic,
            )));
            let browse: Clause = Box::new(ConstScoreQuery::new(all(primaries), 1.0));
            if favor_classical {
                scored(browse, vec![classical], Vec::new())
            } else {
                browse
            }
        } else if params.is_exact {
            let exact = best_of(
                vec![
                    self.builder.phrase(self.fields.title_hamza_kept, text, 1.0),
                    self.builder
                        .phrase(self.fields.content_hamza_kept, text, 1.0),
                ],
                0.0,
            );
            if verbatim {
                with_filter(self.verbatim_first(exact.box_clone(), exact), filters)
            } else {
                scored(
                    with_filter(exact, filters),
                    vec![Factor::Variant(VARIANT_WEIGHT)],
                    Vec::new(),
                )
            }
        } else {
            let mut gate = vec![self.recall_gate(text)];
            gate.extend(filters);
            let mut ranking = self.ranking_clauses(text, verbatim);
            if verbatim {
                ranking.push(constant(
                    self.builder.fuzzy_phrase(
                        self.fields.content,
                        text,
                        FUZZY_WORD_MIN_LETTERS,
                        folded,
                    ),
                    tier::FUZZY_PHRASE,
                ));
            }
            ranking.extend(self.word_pairs(text));
            let collection_poem = self.collection_poem(text);
            ranking.push(constant(
                self.named_collection(text),
                tier::NAMED_COLLECTION,
            ));
            ranking.push(constant(
                collection_poem.box_clone(),
                tier::NAMED_COLLECTION,
            ));
            let mut verbatim_group = vec![self.text_phrase(text), collection_poem];
            verbatim_group.extend(self.respaced_phrases(text));
            let asked_for_poet = asked && topic.is_none();
            let names_a_poet = word_count(text) >= WHOLE_POET_NAME_MIN_WORDS;
            let poet_phrase = || {
                self.builder
                    .phrase(self.fields.poet_name_name_normalized, text, 1.0)
            };
            if asked_for_poet && names_a_poet {
                ranking.push(constant(poet_phrase(), tier::WHOLE_POET_NAME));
                verbatim_group.push(poet_phrase());
            } else if topic.is_none() {
                if asked_for_poet {
                    ranking.push(constant(poet_phrase(), tier::WORD_OF_POET_NAME));
                    ranking.push(constant(
                        all(vec![poet_phrase(), self.poet_with_many_poems()]),
                        tier::WHOLE_POET_NAME,
                    ));
                }
                let whole_name = || {
                    self.builder
                        .whole_value(self.fields.poet_name_compact, text, 1.0)
                };
                ranking.push(if names_a_poet {
                    constant(whole_name(), tier::WHOLE_POET_NAME)
                } else {
                    constant(
                        all(vec![whole_name(), self.poet_with_many_poems()]),
                        tier::WHOLE_POET_NAME,
                    )
                });
                verbatim_group.push(whole_name());
            }
            let should = if verbatim {
                vec![self.verbatim_first(any(verbatim_group), any(ranking))]
            } else {
                ranking
            };
            let ranked = filtered(gate, should);
            let mut factors = Vec::new();
            if favor_classical {
                factors.push(classical);
            }
            let matching: Vec<(Clause, f64)> = if verbatim {
                Vec::new()
            } else {
                self.typed_hamza(text).into_iter().collect()
            };
            if !verbatim {
                factors.push(Factor::Variant(VARIANT_WEIGHT));
                factors.push(Factor::Popularity {
                    weight: POPULARITY_WEIGHT,
                    pivot: POPULARITY_PIVOT,
                });
            }
            scored(ranked, factors, matching)
        };
        let query = if has_text && params.locale.as_deref() == Some(ENGLISH_LOCALE) {
            any(vec![
                query,
                with_filter(
                    self.english_clause(&params.query, params.is_exact),
                    self.filters(params),
                ),
            ])
        } else {
            query
        };
        PoemQueryPlan {
            query,
            has_text,
            favor_classical,
            marks: if has_text {
                self.marks(text, params.is_exact)
            } else {
                Vec::new()
            },
        }
    }
}

pub(crate) fn with_filter(must: Clause, filters: Vec<Clause>) -> Clause {
    let mut clauses: Vec<(Occur, Clause)> = vec![(Occur::Must, must)];
    clauses.extend(
        filters
            .into_iter()
            .map(|filter| (Occur::Must, boxed(ConstScoreQuery::new(filter, 0.0)))),
    );
    Box::new(BooleanQuery::new(clauses))
}
