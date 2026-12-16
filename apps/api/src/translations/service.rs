use std::collections::HashMap;

use async_trait::async_trait;

use crate::database::StoreError;
use crate::feelings::types::FeelingVerse;
use crate::poems::service::parse_verses;
use crate::poems::types::{Facets, Poem, PoemOriginal, PoemSummary, PoemTranslation};
use crate::poets::types::{Poet, PoetRef, PoetSearchResult, PoetSummary};
use crate::search::types::PoemSearchResult;
use crate::taxonomies::types::{Taxonomy, Term, TermStats};
use crate::translations::types::{EndingText, PoemText, TermText, TextRequest, Texts};

pub const DEFAULT_LOCALE: &str = "ar";

#[async_trait]
pub trait TranslationRepository: Send + Sync {
    async fn published(&self, locale: &str) -> Result<bool, StoreError>;
    async fn published_locales(&self) -> Result<Vec<String>, StoreError>;
    async fn texts(&self, locale: &str, request: &TextRequest) -> Result<Texts, StoreError>;
}

pub fn is_locale_code(raw: &str) -> bool {
    let (language, region) = match raw.split_once('-') {
        Some((language, region)) => (language, Some(region)),
        None => (raw, None),
    };
    let language_ok =
        (2..=3).contains(&language.len()) && language.bytes().all(|b| b.is_ascii_lowercase());
    let region_ok = region.is_none_or(|region| {
        (2..=8).contains(&region.len())
            && region
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    });
    language_ok && region_ok && raw != DEFAULT_LOCALE
}

impl Texts {
    fn poem_title(&self, slug: &str, title: &mut String) {
        if let Some(text) = self.poems.get(slug) {
            title.clone_from(text);
        }
    }

    fn poet(&self, poet: &mut PoetRef) {
        if let Some(text) = self.poets.get(&poet.slug) {
            poet.name.clone_from(&text.name);
        }
    }

    fn term(&self, taxonomy: Taxonomy, term: &mut Term) {
        if let Some(text) = self
            .terms
            .get(&taxonomy)
            .and_then(|terms| terms.get(&term.slug))
        {
            term.name.clone_from(&text.name);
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

pub fn apply_summaries(texts: &Texts, mut items: Vec<PoemSummary>) -> Vec<PoemSummary> {
    for item in &mut items {
        texts.summary(item);
    }
    items
}

pub fn apply_poem(
    texts: &Texts,
    locale: &str,
    text: PoemText,
    mut poem: Poem,
) -> (Poem, PoemTranslation) {
    let translation = PoemTranslation {
        locale: locale.to_string(),
        translator: text.translator,
        source: text.source,
        original: PoemOriginal {
            title: poem.title.clone(),
            poet_name: poem.poet.name.clone(),
        },
    };
    let parsed = parse_verses(&text.lines);
    poem.title = text.title;
    poem.verses = parsed.verses;
    poem.preview = parsed.preview;
    poem.keywords = parsed.keywords;
    texts.poet(&mut poem.poet);
    texts.term(Taxonomy::Era, &mut poem.era);
    texts.term(Taxonomy::Meter, &mut poem.meter);
    texts.term(Taxonomy::Theme, &mut poem.theme);
    texts.term(Taxonomy::Rhyme, &mut poem.rhyme);
    texts.term(Taxonomy::PoemType, &mut poem.poem_type);
    for poem_ref in [
        &mut poem.previous_poem,
        &mut poem.next_poem,
        &mut poem.variant_of,
    ]
    .into_iter()
    .flatten()
    {
        texts.poem_title(&poem_ref.slug, &mut poem_ref.title);
    }
    for item in &mut poem.related_poems {
        texts.summary(item);
    }
    (poem, translation)
}

pub async fn summaries(
    repo: &dyn TranslationRepository,
    locale: &str,
    items: Vec<PoemSummary>,
) -> Result<Vec<PoemSummary>, StoreError> {
    let request = TextRequest {
        poems: items.iter().map(|item| item.slug.clone()).collect(),
        poets: items.iter().map(|item| item.poet.slug.clone()).collect(),
        terms: vec![Taxonomy::Meter, Taxonomy::Era],
        ..TextRequest::default()
    };
    let texts = repo.texts(locale, &request).await?;
    Ok(apply_summaries(&texts, items))
}

pub async fn poem(
    repo: &dyn TranslationRepository,
    locale: &str,
    poem: Poem,
) -> Result<(Poem, Option<PoemTranslation>), StoreError> {
    let request = TextRequest {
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
        ..TextRequest::default()
    };
    let mut texts = repo.texts(locale, &request).await?;
    let Some(text) = texts.poem.take() else {
        return Ok((poem, None));
    };
    let (poem, translation) = apply_poem(&texts, locale, text, poem);
    Ok((poem, Some(translation)))
}

fn rename_counts(terms: Option<&HashMap<String, TermText>>, counts: &mut [TermStats]) {
    let Some(terms) = terms else {
        return;
    };
    for count in counts {
        if let Some(text) = terms.get(&count.slug) {
            count.name.clone_from(&text.name);
        }
    }
}

pub async fn translate_facets(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut facets: Facets,
) -> Result<Facets, StoreError> {
    let request = TextRequest {
        terms: vec![Taxonomy::Meter, Taxonomy::Rhyme, Taxonomy::Theme],
        ..TextRequest::default()
    };
    let texts = repo.texts(locale, &request).await?;
    rename_counts(texts.terms.get(&Taxonomy::Meter), &mut facets.meters);
    rename_counts(texts.terms.get(&Taxonomy::Rhyme), &mut facets.rhymes);
    rename_counts(texts.terms.get(&Taxonomy::Theme), &mut facets.themes);
    Ok(facets)
}

pub async fn poet(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut poet: Poet,
) -> Result<(Poet, Option<String>), StoreError> {
    let request = TextRequest {
        poets: vec![poet.slug.clone()],
        terms: vec![Taxonomy::Era],
        ..TextRequest::default()
    };
    let mut texts = repo.texts(locale, &request).await?;
    let Some(text) = texts.poets.remove(&poet.slug) else {
        return Ok((poet, None));
    };
    let original = std::mem::replace(&mut poet.name, text.name);
    poet.nickname = text.nickname;
    poet.biography = text.biography;
    texts.term(Taxonomy::Era, &mut poet.era);
    Ok((poet, Some(original)))
}

pub async fn translate_poet_summaries(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut items: Vec<PoetSummary>,
) -> Result<Vec<PoetSummary>, StoreError> {
    let request = TextRequest {
        poets: items.iter().map(|item| item.slug.clone()).collect(),
        ..TextRequest::default()
    };
    let texts = repo.texts(locale, &request).await?;
    for item in &mut items {
        if let Some(text) = texts.poets.get(&item.slug) {
            item.name.clone_from(&text.name);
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
    let request = TextRequest {
        poems: poems.iter().map(|result| result.slug.clone()).collect(),
        poets: poems
            .iter()
            .map(|result| result.poet.slug.clone())
            .chain(poets.iter().map(|result| result.slug.clone()))
            .collect(),
        terms: vec![Taxonomy::Meter, Taxonomy::Era],
        ..TextRequest::default()
    };
    let texts = repo.texts(locale, &request).await?;
    for result in &mut poems {
        texts.poem_title(&result.slug, &mut result.title);
        texts.poet(&mut result.poet);
        texts.term(Taxonomy::Meter, &mut result.meter);
        texts.term(Taxonomy::Era, &mut result.era);
    }
    for result in &mut poets {
        if let Some(text) = texts.poets.get(&result.slug) {
            result.name.clone_from(&text.name);
        }
        texts.term(Taxonomy::Era, &mut result.era);
    }
    Ok((poems, poets))
}

pub async fn feeling_verses(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut items: Vec<FeelingVerse>,
) -> Result<Vec<FeelingVerse>, StoreError> {
    let request = TextRequest {
        poems: items.iter().map(|item| item.poem.slug.clone()).collect(),
        poets: items.iter().map(|item| item.poet.slug.clone()).collect(),
        terms: vec![Taxonomy::Era],
        feelings: true,
        verses: items
            .iter()
            .map(|item| (item.poem.slug.clone(), item.position))
            .collect(),
        ..TextRequest::default()
    };
    let texts = repo.texts(locale, &request).await?;
    for item in &mut items {
        if let Some(content) = texts.verses.get(&(item.poem.slug.clone(), item.position)) {
            item.parts = content.split('*').map(str::to_string).collect();
        }
        if let Some(feeling) = texts.feelings.get(&item.feeling.slug) {
            item.feeling.name.clone_from(&feeling.name);
        }
        texts.poem_title(&item.poem.slug, &mut item.poem.title);
        texts.poet(&mut item.poet);
        texts.term(Taxonomy::Era, &mut item.era);
    }
    Ok(items)
}

pub async fn feelings(
    repo: &dyn TranslationRepository,
    locale: &str,
) -> Result<HashMap<String, TermText>, StoreError> {
    let request = TextRequest {
        feelings: true,
        ..TextRequest::default()
    };
    Ok(repo.texts(locale, &request).await?.feelings)
}

pub async fn terms(
    repo: &dyn TranslationRepository,
    locale: &str,
    taxonomy: Taxonomy,
) -> Result<HashMap<String, TermText>, StoreError> {
    let request = TextRequest {
        terms: vec![taxonomy],
        ..TextRequest::default()
    };
    Ok(repo
        .texts(locale, &request)
        .await?
        .terms
        .remove(&taxonomy)
        .unwrap_or_default())
}

pub async fn endings(
    repo: &dyn TranslationRepository,
    locale: &str,
) -> Result<HashMap<String, EndingText>, StoreError> {
    let request = TextRequest {
        endings: true,
        ..TextRequest::default()
    };
    Ok(repo.texts(locale, &request).await?.endings)
}

pub async fn glosses(
    repo: &dyn TranslationRepository,
    locale: &str,
    words: Vec<String>,
) -> Result<HashMap<String, String>, StoreError> {
    let request = TextRequest {
        words,
        ..TextRequest::default()
    };
    Ok(repo.texts(locale, &request).await?.glosses)
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use async_trait::async_trait;

    use super::*;
    use crate::poems::types::PoemRef;

    #[test]
    fn a_locale_code_is_a_lowercase_language_with_an_optional_region() {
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
        requests: Mutex<Vec<TextRequest>>,
    }

    #[async_trait]
    impl TranslationRepository for Recorder {
        async fn published(&self, _: &str) -> Result<bool, StoreError> {
            Ok(true)
        }

        async fn published_locales(&self) -> Result<Vec<String>, StoreError> {
            Ok(vec!["en".into()])
        }

        async fn texts(&self, _: &str, request: &TextRequest) -> Result<Texts, StoreError> {
            self.requests
                .lock()
                .expect("the requests")
                .push(TextRequest {
                    poem: request.poem.clone(),
                    poems: request.poems.clone(),
                    poets: request.poets.clone(),
                    terms: request.terms.clone(),
                    ..TextRequest::default()
                });
            Ok(Texts {
                poem: Some(PoemText {
                    title: "Translated".into(),
                    translator: None,
                    source: None,
                    lines: vec!["one*two".into()],
                }),
                ..Texts::default()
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
        let (translated, translation) = poem(&repo, "en", arabic_poem()).await.expect("a poem");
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
