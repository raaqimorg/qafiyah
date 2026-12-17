use std::ops::Bound;

use qafiyah_search::{Analyzer, ENGLISH_LOCALE, PoemFields, TextField};
use tantivy::Term;
use tantivy::query::{BooleanQuery, ConstScoreQuery, Occur, RangeQuery, TermQuery};
use tantivy::schema::IndexRecordOption;

use super::highlight::Mark;
use super::query::{
    Builder, ByEra, Clause, Factor, Words, all, any, at_least, best_of, boxed, constant, filtered,
    one_of, scored, tier,
};
use super::rules::{
    ALL_BUT_ONE, CLASSICAL_ERA_WEIGHT, FUZZY_WORD_MIN_LETTERS, NAMED_COLLECTION_AND_POET_WORDS,
    NAMED_COLLECTION_WORDS, ONE_WORD_POET_MIN_POEMS, POPULARITY_PIVOT, POPULARITY_WEIGHT,
    RECALL_FLOOR, RESPACED_SHARE, STANDALONE_HAMZA, TYPED_HAMZA_WEIGHT, VARIANT_WEIGHT,
    VERBATIM_ERA_STEP, VERBATIM_FLOOR, VERBATIM_MIN_WORDS, VERBATIM_TIE_BREAKER,
    WHOLE_POET_NAME_MIN_WORDS, WORD_PAIRS_MIN_WORDS, WORD_PAIRS_ONE_WRONG_WORD_BREAKS, asked_topic,
    folded, hamza_words, tier as tiers, without_request_words, word_count,
};
use crate::search::types::PoemSearchParams;

const SPACINGS: [Analyzer; 2] = [Analyzer::ParticlesSplit, Analyzer::ParticlesJoined];

struct PoemFieldSpec {
    surface: TextField,
    stemmed: TextField,
    poet_surface: Option<(TextField, TextField)>,
    weight: i64,
    exact: Option<(TextField, TextField)>,
}

pub(crate) struct PoemQueryPlan {
    pub query: Clause,
    pub has_text: bool,
    pub favor_classical: bool,
    pub marks: Vec<Mark>,
}

pub(crate) struct PoemQuery<'a> {
    pub b: &'a Builder<'a>,
    pub f: &'a PoemFields,
}

impl PoemQuery<'_> {
    fn specs(&self) -> [PoemFieldSpec; 2] {
        let f = self.f;
        [
            PoemFieldSpec {
                surface: f.title,
                stemmed: f.title_stemmed,
                poet_surface: None,
                weight: 4,
                exact: Some((f.title_exact, f.title_spelled)),
            },
            PoemFieldSpec {
                surface: f.content,
                stemmed: f.content_stemmed,
                poet_surface: Some((f.poet_name, f.poet_name_stemmed)),
                weight: 1,
                exact: None,
            },
        ]
    }

    fn many_poems(&self) -> Clause {
        Box::new(RangeQuery::new(
            Bound::Included(Term::from_field_i64(
                self.f.poet_poems_count,
                ONE_WORD_POET_MIN_POEMS,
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
                        self.b.phrase_as(self.f.title, *analyzer, query, 1.0),
                        self.b.phrase_as(self.f.content, *analyzer, query, 1.0),
                    ],
                    0.0,
                )
            })
            .collect()
    }

    fn respaced_phrase_in(&self, field: TextField, query: &str, boost: f64) -> Vec<Clause> {
        SPACINGS
            .iter()
            .map(|analyzer| self.b.phrase_as(field, *analyzer, query, boost))
            .collect()
    }

    fn phrase_in_any_spacing(&self, field: TextField, query: &str, boost: i64) -> Clause {
        let mut spacings = vec![self.b.phrase(field, query, tier(boost))];
        spacings.extend(self.respaced_phrase_in(field, query, tier(boost / RESPACED_SHARE)));
        best_of(spacings, 0.0)
    }

    fn text_phrase(&self, query: &str) -> Clause {
        best_of(
            vec![
                self.b.phrase(self.f.title, query, 1.0),
                self.b.phrase(self.f.content, query, 1.0),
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
                        self.b.phrase(self.f.content, &pair.join(" "), 1.0),
                        tiers::WORD_PAIR,
                    )
                })
                .collect();
            let found = pairs.len().saturating_sub(WORD_PAIRS_ONE_WRONG_WORD_BREAKS);
            at_least(pairs, found)
        })
    }

    fn collection_poem(&self, query: &str) -> Clause {
        all(vec![
            self.b
                .match_words(self.f.collection_name_stemmed, query, Words::Any, 1.0),
            self.b.match_words(
                self.f.poet_name_name,
                query,
                Words::AtLeast(NAMED_COLLECTION_AND_POET_WORDS),
                1.0,
            ),
        ])
    }

    fn named_collection(&self, query: &str) -> Clause {
        all(vec![
            self.b
                .match_words(self.f.collection_name, query, Words::Any, 1.0),
            self.b.cross_fields(
                &[self.f.collection_name, self.f.poet_name],
                query,
                Words::AtLeast(NAMED_COLLECTION_WORDS),
                1.0,
            ),
        ])
    }

    fn recall_gate(&self, query: &str) -> Clause {
        let f = self.f;
        let mut admitted = vec![
            self.b.cross_fields(
                &[f.title_stemmed, f.content_stemmed, f.poet_name_stemmed],
                query,
                Words::AtLeast(RECALL_FLOOR),
                1.0,
            ),
            self.b
                .cross_fields(&[f.title, f.content, f.poet_name], query, Words::All, 1.0),
            self.named_collection(query),
            self.collection_poem(query),
            self.b.phrase(f.poet_name_name, query, 1.0),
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
        let field = if stemmed { spec.stemmed } else { spec.surface };
        match spec.poet_surface {
            Some((poet, poet_stemmed)) => {
                let poet_field = if stemmed { poet_stemmed } else { poet };
                self.b
                    .cross_fields(&[field, poet_field], query, words, tier(boost))
            }
            None => self.b.match_words(field, query, words, tier(boost)),
        }
    }

    fn ranking_clauses(&self, query: &str, verbatim: bool) -> Vec<Clause> {
        let mut should = Vec::new();
        for spec in self.specs() {
            let weight = spec.weight;
            if let Some((exact, spelled)) = spec.exact {
                if verbatim {
                    should.push(self.b.whole(
                        exact,
                        query,
                        tier(tiers::SURFACE_EXACT.saturating_mul(weight)),
                    ));
                } else {
                    let typed = hamza_words(query);
                    let spelled_as_typed = (!typed.is_empty()).then(|| {
                        self.b
                            .match_words(spelled, &typed.join(" "), Words::All, 1.0)
                    });
                    let titled = |found: Clause, spaced: Clause, boost: i64| {
                        let mut filter = vec![found, spaced];
                        if let Some(spelled) = &spelled_as_typed {
                            filter.push(spelled.box_clone());
                        }
                        constant(all(filter), boost)
                    };
                    let as_typed = self.b.phrase(spec.surface, query, 1.0);
                    let respaced = any(self.respaced_phrase_in(spec.surface, query, 1.0));
                    let starts = self.b.prefix(exact, query);
                    should.push(titled(
                        self.b.whole(exact, query, 1.0),
                        as_typed.box_clone(),
                        tiers::TITLE_EXACT,
                    ));
                    should.push(best_of(
                        vec![
                            titled(starts.box_clone(), as_typed, tiers::TITLE_START),
                            titled(starts, respaced, tiers::TITLE_START / RESPACED_SHARE),
                        ],
                        0.0,
                    ));
                }
            }
            should.push(self.phrase_in_any_spacing(
                spec.surface,
                query,
                tiers::SURFACE_PHRASE.saturating_mul(weight),
            ));
            should.push(self.b.phrase(spec.stemmed, query, tier(tiers::STEM_PHRASE)));
            should.push(self.words_of(
                &spec,
                false,
                query,
                Words::All,
                tiers::SURFACE_ALL.saturating_mul(weight),
            ));
            should.push(self.words_of(&spec, true, query, Words::All, tiers::STEM_ALL));
            should.push(self.words_of(
                &spec,
                false,
                query,
                Words::AtLeast(ALL_BUT_ONE),
                tiers::SURFACE_MOST.saturating_mul(weight),
            ));
            should.push(self.b.match_words(
                spec.stemmed,
                query,
                Words::Any,
                tier(tiers::STEM_SOME),
            ));
        }
        should
    }

    fn typed_hamza(&self, query: &str) -> Option<(Clause, f64)> {
        let words = hamza_words(query);
        (!words.is_empty()).then(|| {
            (
                any(vec![
                    self.b.cross_fields(
                        &[self.f.title_spelled, self.f.content_spelled],
                        &words.join(" "),
                        Words::All,
                        1.0,
                    ),
                    self.b.phrase(self.f.poet_name_name, query, 1.0),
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
        let f = self.f;
        [
            (f.poet_slug, &params.filters.poets),
            (f.era_slug, &params.filters.eras),
            (f.meter_slug, &params.filters.meters),
            (f.theme_slug, &params.filters.themes),
            (f.rhyme_slug, &params.filters.rhymes),
            (f.poem_type_slug, &params.filters.poem_types),
            (f.collection_slug, &params.filters.collections),
        ]
        .into_iter()
        .filter(|(_, values)| !values.is_empty())
        .map(|(field, values)| one_of(field, values))
        .collect()
    }

    fn marks(&self, query: &str, is_exact: bool) -> Vec<Mark> {
        let f = self.f;
        if is_exact {
            return vec![Mark::phrase(
                f.content_hamza,
                self.b.tokens(Analyzer::HamzaKept, query),
            )];
        }
        if query.contains(STANDALONE_HAMZA) {
            return vec![Mark::any(
                f.content_hamza,
                self.b.tokens(Analyzer::HamzaKept, query),
            )];
        }
        let surface = self.b.tokens(Analyzer::Normalized, query);
        let stemmed = self.b.tokens(Analyzer::Stemmed, query);
        let mut marks = vec![
            Mark::phrase(f.content, surface.clone()),
            Mark::phrase(f.content_stemmed, stemmed.clone()),
            Mark::every(f.content, surface),
            Mark::every(f.content_stemmed, stemmed.clone()),
            Mark::any(f.content_stemmed, stemmed),
        ];
        marks.extend(
            SPACINGS
                .iter()
                .map(|analyzer| Mark::phrase(f.content, self.b.tokens(*analyzer, query))),
        );
        marks
    }

    fn english_clause(&self, query: &str, is_exact: bool) -> Clause {
        let f = self.f;
        if is_exact {
            return best_of(
                vec![
                    self.b.phrase(f.title_en, query, 1.0),
                    self.b.phrase(f.content_en, query, 1.0),
                ],
                0.0,
            );
        }
        let gate = vec![self.b.cross_fields(
            &[f.content_en, f.title_en, f.poet_name_en],
            query,
            Words::All,
            1.0,
        )];
        let ranking = vec![
            constant(self.b.phrase(f.title_en, query, 1.0), tiers::TITLE_START),
            constant(
                self.b.phrase(f.poet_name_en, query, 1.0),
                tiers::WORD_OF_POET_NAME,
            ),
            constant(
                self.b.phrase(f.content_en, query, 1.0),
                tiers::SURFACE_PHRASE,
            ),
            self.b.match_words(f.title_en, query, Words::Any, 1.0),
            self.b.match_words(f.content_en, query, Words::Any, 1.0),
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
        let topic = asked_topic(&searched).filter(|_| asked);
        let text = topic.unwrap_or(searched.as_str());
        let filters = self.filters(params);
        let favor_classical = params.filters.eras.is_empty();
        let verbatim = word_count(text) >= VERBATIM_MIN_WORDS;
        let classical = Factor::ClassicalEra(CLASSICAL_ERA_WEIGHT);

        let query: Clause = if !has_text {
            let mut primaries = filters;
            primaries.push(Box::new(TermQuery::new(
                Term::from_field_bool(self.f.is_primary, true),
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
                    self.b.phrase(self.f.title_hamza, text, 1.0),
                    self.b.phrase(self.f.content_hamza, text, 1.0),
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
                    self.b
                        .fuzzy_phrase(self.f.content, text, FUZZY_WORD_MIN_LETTERS, folded),
                    tiers::FUZZY_PHRASE,
                ));
            }
            ranking.extend(self.word_pairs(text));
            let collection_poem = self.collection_poem(text);
            ranking.push(constant(
                self.named_collection(text),
                tiers::NAMED_COLLECTION,
            ));
            ranking.push(constant(
                collection_poem.box_clone(),
                tiers::NAMED_COLLECTION,
            ));
            let mut verbatim_group = vec![self.text_phrase(text), collection_poem];
            verbatim_group.extend(self.respaced_phrases(text));
            let asked_for_poet = asked && topic.is_none();
            let names_a_poet = word_count(text) >= WHOLE_POET_NAME_MIN_WORDS;
            let poet_phrase = || self.b.phrase(self.f.poet_name_name, text, 1.0);
            if asked_for_poet && names_a_poet {
                ranking.push(constant(poet_phrase(), tiers::WHOLE_POET_NAME));
                verbatim_group.push(poet_phrase());
            } else if topic.is_none() {
                if asked_for_poet {
                    ranking.push(constant(poet_phrase(), tiers::WORD_OF_POET_NAME));
                    ranking.push(constant(
                        all(vec![poet_phrase(), self.many_poems()]),
                        tiers::WHOLE_POET_NAME,
                    ));
                }
                let whole_name = || self.b.whole(self.f.poet_name_compact, text, 1.0);
                ranking.push(if names_a_poet {
                    constant(whole_name(), tiers::WHOLE_POET_NAME)
                } else {
                    constant(
                        all(vec![whole_name(), self.many_poems()]),
                        tiers::WHOLE_POET_NAME,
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
