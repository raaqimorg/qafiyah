use std::collections::HashMap;

use crate::database::StoreError;
use crate::features::feelings::types::FeelingVerse;
use crate::features::poems::service::parse_verses;
use crate::features::poems::types::{Facets, Poem, PoemOriginal, PoemSummary, PoemTranslation};
use crate::features::poets::types::{Poet, PoetRef, PoetSearchResult, PoetSummary};
use crate::features::search::types::PoemSearchResult;
use crate::features::taxonomies::types::{Taxonomy, Term, TermStats};
use crate::features::translations::repository::TranslationRepository;
use crate::features::translations::types::{
    TermTranslationRow, TranslationRequest, TranslationRows, WordEndingTranslationRow,
};

pub const DEFAULT_LOCALE: &str = "ar";

pub fn is_locale_code(raw: &str) -> bool {
    let (primary, region) = match raw.split_once('-') {
        Some((primary, region)) => (primary, Some(region)),
        None => (raw, None),
    };
    let is_primary_valid =
        (2..=3).contains(&primary.len()) && primary.bytes().all(|b| b.is_ascii_lowercase());
    let is_region_valid = region.is_none_or(|region| {
        (2..=8).contains(&region.len())
            && region
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    });
    is_primary_valid && is_region_valid && raw != DEFAULT_LOCALE
}

impl TranslationRows {
    fn poem_title(&self, slug: &str, title: &mut String) {
        if let Some(row) = self.poems.get(slug) {
            title.clone_from(row);
        }
    }

    fn poet(&self, poet: &mut PoetRef) {
        if let Some(row) = self.poets.get(&poet.slug) {
            poet.name.clone_from(&row.name);
        }
    }

    fn term(&self, taxonomy: Taxonomy, term: &mut Term) {
        if let Some(row) = self
            .terms
            .get(&taxonomy)
            .and_then(|terms| terms.get(&term.slug))
        {
            term.name.clone_from(&row.name);
        }
    }

    fn summary(&self, item: &mut PoemSummary) {
        self.poem_title(&item.slug, &mut item.title);
        self.poet(&mut item.poet);
        self.term(Taxonomy::Meter, &mut item.meter);
        if let Some(era) = item.era.as_mut() {
            self.term(Taxonomy::Era, era);
        }
    }
}

pub async fn translate_poem_summaries(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut items: Vec<PoemSummary>,
) -> Result<Vec<PoemSummary>, StoreError> {
    let request = TranslationRequest {
        poems: items.iter().map(|item| item.slug.clone()).collect(),
        poets: items.iter().map(|item| item.poet.slug.clone()).collect(),
        terms: vec![Taxonomy::Meter, Taxonomy::Era],
        ..TranslationRequest::default()
    };
    let rows = repo.list_translations(locale, &request).await?;
    for item in &mut items {
        rows.summary(item);
    }
    Ok(items)
}

pub async fn translate_poem(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut poem: Poem,
) -> Result<(Poem, Option<PoemTranslation>), StoreError> {
    let request = TranslationRequest {
        poem: Some(poem.slug.clone()),
        poems: [&poem.previous_poem, &poem.next_poem, &poem.variant_of]
            .into_iter()
            .flatten()
            .map(|poem_ref| poem_ref.slug.clone())
            .chain(poem.related_poems.iter().map(|item| item.slug.clone()))
            .collect(),
        poets: std::iter::once(poem.poet.slug.clone())
            .chain(poem.related_poems.iter().map(|item| item.poet.slug.clone()))
            .collect(),
        terms: vec![
            Taxonomy::Era,
            Taxonomy::Meter,
            Taxonomy::Theme,
            Taxonomy::Rhyme,
            Taxonomy::PoemType,
        ],
        ..TranslationRequest::default()
    };
    let mut rows = repo.list_translations(locale, &request).await?;
    let Some(row) = rows.poem.take() else {
        return Ok((poem, None));
    };
    let translation = PoemTranslation {
        locale: locale.to_string(),
        translator: row.translator,
        source: row.source,
        original: PoemOriginal {
            title: poem.title.clone(),
            poet_name: poem.poet.name.clone(),
        },
    };
    let parsed = parse_verses(&row.verses);
    poem.title = row.title;
    poem.verses = parsed.verses;
    poem.preview = parsed.preview;
    poem.keywords = parsed.keywords;
    rows.poet(&mut poem.poet);
    rows.term(Taxonomy::Era, &mut poem.era);
    rows.term(Taxonomy::Meter, &mut poem.meter);
    rows.term(Taxonomy::Theme, &mut poem.theme);
    rows.term(Taxonomy::Rhyme, &mut poem.rhyme);
    rows.term(Taxonomy::PoemType, &mut poem.poem_type);
    for poem_ref in [
        &mut poem.previous_poem,
        &mut poem.next_poem,
        &mut poem.variant_of,
    ]
    .into_iter()
    .flatten()
    {
        rows.poem_title(&poem_ref.slug, &mut poem_ref.title);
    }
    for item in &mut poem.related_poems {
        rows.summary(item);
    }
    Ok((poem, Some(translation)))
}

fn rename_counts(terms: Option<&HashMap<String, TermTranslationRow>>, counts: &mut [TermStats]) {
    let Some(terms) = terms else {
        return;
    };
    for count in counts {
        if let Some(row) = terms.get(&count.slug) {
            count.name.clone_from(&row.name);
        }
    }
}

pub async fn translate_facets(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut facets: Facets,
) -> Result<Facets, StoreError> {
    let request = TranslationRequest {
        terms: vec![Taxonomy::Meter, Taxonomy::Rhyme, Taxonomy::Theme],
        ..TranslationRequest::default()
    };
    let rows = repo.list_translations(locale, &request).await?;
    rename_counts(rows.terms.get(&Taxonomy::Meter), &mut facets.meters);
    rename_counts(rows.terms.get(&Taxonomy::Rhyme), &mut facets.rhymes);
    rename_counts(rows.terms.get(&Taxonomy::Theme), &mut facets.themes);
    Ok(facets)
}

pub async fn translate_poet(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut poet: Poet,
) -> Result<(Poet, Option<String>), StoreError> {
    let request = TranslationRequest {
        poets: vec![poet.slug.clone()],
        terms: vec![Taxonomy::Era],
        ..TranslationRequest::default()
    };
    let mut rows = repo.list_translations(locale, &request).await?;
    let Some(row) = rows.poets.remove(&poet.slug) else {
        return Ok((poet, None));
    };
    let original = std::mem::replace(&mut poet.name, row.name);
    poet.nickname = row.nickname;
    poet.biography = row.biography;
    rows.term(Taxonomy::Era, &mut poet.era);
    Ok((poet, Some(original)))
}

pub async fn translate_poet_summaries(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut items: Vec<PoetSummary>,
) -> Result<Vec<PoetSummary>, StoreError> {
    let request = TranslationRequest {
        poets: items.iter().map(|item| item.slug.clone()).collect(),
        ..TranslationRequest::default()
    };
    let rows = repo.list_translations(locale, &request).await?;
    for item in &mut items {
        if let Some(row) = rows.poets.get(&item.slug) {
            item.name.clone_from(&row.name);
        }
    }
    Ok(items)
}

pub async fn translate_search_results(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut poems: Vec<PoemSearchResult>,
    mut poets: Vec<PoetSearchResult>,
) -> Result<(Vec<PoemSearchResult>, Vec<PoetSearchResult>), StoreError> {
    let request = TranslationRequest {
        poems: poems.iter().map(|result| result.slug.clone()).collect(),
        poets: poems
            .iter()
            .map(|result| result.poet.slug.clone())
            .chain(poets.iter().map(|result| result.slug.clone()))
            .collect(),
        terms: vec![Taxonomy::Meter, Taxonomy::Era],
        ..TranslationRequest::default()
    };
    let rows = repo.list_translations(locale, &request).await?;
    for result in &mut poems {
        rows.poem_title(&result.slug, &mut result.title);
        rows.poet(&mut result.poet);
        rows.term(Taxonomy::Meter, &mut result.meter);
        rows.term(Taxonomy::Era, &mut result.era);
    }
    for result in &mut poets {
        if let Some(row) = rows.poets.get(&result.slug) {
            result.name.clone_from(&row.name);
        }
        rows.term(Taxonomy::Era, &mut result.era);
    }
    Ok((poems, poets))
}

pub async fn translate_feeling_verses(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut items: Vec<FeelingVerse>,
) -> Result<Vec<FeelingVerse>, StoreError> {
    let request = TranslationRequest {
        poems: items.iter().map(|item| item.poem.slug.clone()).collect(),
        poets: items.iter().map(|item| item.poet.slug.clone()).collect(),
        terms: vec![Taxonomy::Era],
        has_feelings: true,
        verses: items
            .iter()
            .map(|item| (item.poem.slug.clone(), item.position))
            .collect(),
        ..TranslationRequest::default()
    };
    let rows = repo.list_translations(locale, &request).await?;
    for item in &mut items {
        if let Some(content) = rows.verses.get(&(item.poem.slug.clone(), item.position)) {
            item.parts = content.split('*').map(str::to_string).collect();
        }
        if let Some(feeling) = rows.feelings.get(&item.feeling.slug) {
            item.feeling.name.clone_from(&feeling.name);
        }
        rows.poem_title(&item.poem.slug, &mut item.poem.title);
        rows.poet(&mut item.poet);
        rows.term(Taxonomy::Era, &mut item.era);
    }
    Ok(items)
}

pub async fn list_feeling_translations(
    repo: &dyn TranslationRepository,
    locale: &str,
) -> Result<HashMap<String, TermTranslationRow>, StoreError> {
    let request = TranslationRequest {
        has_feelings: true,
        ..TranslationRequest::default()
    };
    Ok(repo.list_translations(locale, &request).await?.feelings)
}

pub async fn list_term_translations(
    repo: &dyn TranslationRepository,
    locale: &str,
    taxonomy: Taxonomy,
) -> Result<HashMap<String, TermTranslationRow>, StoreError> {
    let request = TranslationRequest {
        terms: vec![taxonomy],
        ..TranslationRequest::default()
    };
    Ok(repo
        .list_translations(locale, &request)
        .await?
        .terms
        .remove(&taxonomy)
        .unwrap_or_default())
}

pub async fn list_word_ending_translations(
    repo: &dyn TranslationRepository,
    locale: &str,
) -> Result<HashMap<String, WordEndingTranslationRow>, StoreError> {
    let request = TranslationRequest {
        has_word_endings: true,
        ..TranslationRequest::default()
    };
    Ok(repo.list_translations(locale, &request).await?.word_endings)
}

pub async fn list_meanings(
    repo: &dyn TranslationRepository,
    locale: &str,
    words: Vec<String>,
) -> Result<HashMap<String, String>, StoreError> {
    let request = TranslationRequest {
        words,
        ..TranslationRequest::default()
    };
    Ok(repo.list_translations(locale, &request).await?.meanings)
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use async_trait::async_trait;

    use super::*;
    use crate::features::poems::types::PoemRef;
    use crate::features::translations::types::PoemTranslationRow;

    #[test]
    fn a_locale_code_is_two_or_three_lowercase_letters_with_an_optional_region() {
        for good in ["en", "ja", "fil", "pt-br", "zh-hant"] {
            assert!(is_locale_code(good), "{good}");
        }
        for bad in [
            "",
            "e",
            "EN",
            "en-",
            "en_US",
            "english",
            "en-x",
            "en-abcdefghi",
            "a1",
        ] {
            assert!(!is_locale_code(bad), "{bad}");
        }
    }

    #[test]
    fn the_default_locale_is_never_a_translation_locale() {
        assert!(!is_locale_code(DEFAULT_LOCALE));
    }

    #[derive(Default)]
    struct Recorder {
        requests: Mutex<Vec<TranslationRequest>>,
    }

    #[async_trait]
    impl TranslationRepository for Recorder {
        async fn is_published(&self, _: &str) -> Result<bool, StoreError> {
            Ok(true)
        }

        async fn list_published_locales(&self) -> Result<Vec<String>, StoreError> {
            Ok(vec!["en".into()])
        }

        async fn list_translations(
            &self,
            _: &str,
            request: &TranslationRequest,
        ) -> Result<TranslationRows, StoreError> {
            self.requests
                .lock()
                .expect("the requests")
                .push(TranslationRequest {
                    poem: request.poem.clone(),
                    poems: request.poems.clone(),
                    poets: request.poets.clone(),
                    terms: request.terms.clone(),
                    ..TranslationRequest::default()
                });
            Ok(TranslationRows {
                poem: Some(PoemTranslationRow {
                    title: "Translated".into(),
                    translator: None,
                    source: None,
                    verses: vec!["one*two".into()],
                }),
                ..TranslationRows::default()
            })
        }
    }

    fn term(slug: &str) -> Term {
        Term {
            name: slug.into(),
            slug: slug.into(),
        }
    }

    fn poet(slug: &str) -> PoetRef {
        PoetRef {
            name: slug.into(),
            slug: slug.into(),
            has_avatar: false,
            is_anonymous: false,
        }
    }

    fn poem_ref(slug: &str) -> Option<PoemRef> {
        Some(PoemRef {
            title: slug.into(),
            slug: slug.into(),
        })
    }

    fn arabic_poem() -> Poem {
        Poem {
            title: "original".into(),
            slug: "poem".into(),
            verses: Vec::new(),
            verse_count: 1,
            preview: String::new(),
            keywords: String::new(),
            poet: poet("poet"),
            era: term("era"),
            meter: term("meter"),
            theme: term("theme"),
            rhyme: term("rhyme"),
            poem_type: term("type"),
            variant_source: None,
            previous_poem: poem_ref("previous"),
            next_poem: poem_ref("next"),
            variant_of: None,
            variants: Vec::new(),
            related_poems: vec![PoemSummary {
                title: "related".into(),
                slug: "related".into(),
                poet: poet("other"),
                meter: term("meter"),
                era: Some(term("era")),
            }],
            translation: None,
        }
    }

    #[tokio::test]
    async fn a_translated_poem_reads_all_its_texts_in_one_repository_call() {
        let repo = Recorder::default();
        let (translated, translation) = translate_poem(&repo, "en", arabic_poem())
            .await
            .expect("a poem");
        let requests = repo.requests.into_inner().expect("the requests");
        assert_eq!(requests.len(), 1);
        let request = &requests[0];
        assert_eq!(request.poem.as_deref(), Some("poem"));
        assert_eq!(request.poems, ["previous", "next", "related"]);
        assert_eq!(request.poets, ["poet", "other"]);
        assert_eq!(request.terms.len(), 5);
        assert_eq!(translated.title, "Translated");
        assert_eq!(
            translation.expect("a translation").original.title,
            "original"
        );
    }
}
