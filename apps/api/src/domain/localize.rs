use std::collections::HashMap;

use futures_util::future::try_join_all;

use crate::domain::feelings::FeelingVerse;
use crate::domain::poems::{FacetCounts, Poem, PoemSummary, parse_poem_rows};
use crate::domain::poets::PoetProfile;
use crate::domain::search::PoetListing;
use crate::domain::taxonomy::TermCount;
use crate::domain::translations::{PoemText, PoetText, TermKind, TermText, TranslationRepository};
use crate::domain::{PoetBrief, StoreError, Term};

pub struct PoemTranslation {
    pub locale: String,
    pub translator: Option<String>,
    pub source: Option<String>,
    pub original_title: String,
    pub original_poet_name: String,
}

#[derive(Default)]
pub struct Texts {
    pub poems: HashMap<String, String>,
    pub poets: HashMap<String, PoetText>,
    pub terms: HashMap<TermKind, HashMap<String, TermText>>,
}

impl Texts {
    fn poem_title(&self, slug: &str, title: &mut String) {
        if let Some(text) = self.poems.get(slug) {
            title.clone_from(text);
        }
    }

    fn poet(&self, poet: &mut PoetBrief) {
        if let Some(text) = self.poets.get(&poet.slug) {
            poet.name.clone_from(&text.name);
        }
    }

    fn term(&self, kind: TermKind, term: &mut Term) {
        if let Some(text) = self
            .terms
            .get(&kind)
            .and_then(|terms| terms.get(&term.slug))
        {
            term.name.clone_from(&text.name);
        }
    }

    fn summary(&self, item: &mut PoemSummary) {
        self.poem_title(&item.slug, &mut item.title);
        self.poet(&mut item.poet);
        self.term(TermKind::Meters, &mut item.meter);
        if let Some(era) = item.era.as_mut() {
            self.term(TermKind::Eras, era);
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
        original_title: poem.title.clone(),
        original_poet_name: poem.poet.name.clone(),
    };
    let parsed = parse_poem_rows(&text.lines);
    poem.title = text.title;
    poem.verses = parsed.verses;
    poem.sample = parsed.sample;
    poem.keywords = parsed.keywords;
    texts.poet(&mut poem.poet);
    texts.term(TermKind::Eras, &mut poem.era);
    texts.term(TermKind::Meters, &mut poem.meter);
    texts.term(TermKind::Themes, &mut poem.theme);
    texts.term(TermKind::Rhymes, &mut poem.rhyme);
    texts.term(TermKind::PoemTypes, &mut poem.poem_type);
    for link in [&mut poem.prev, &mut poem.next, &mut poem.recension_of]
        .into_iter()
        .flatten()
    {
        texts.poem_title(&link.slug, &mut link.title);
    }
    for item in &mut poem.related {
        texts.summary(item);
    }
    (poem, translation)
}

async fn terms(
    repo: &dyn TranslationRepository,
    locale: &str,
    kinds: &[TermKind],
) -> Result<HashMap<TermKind, HashMap<String, TermText>>, StoreError> {
    let texts = try_join_all(kinds.iter().map(|kind| repo.term_texts(locale, *kind))).await?;
    Ok(kinds.iter().copied().zip(texts).collect())
}

pub async fn summaries(
    repo: &dyn TranslationRepository,
    locale: &str,
    items: Vec<PoemSummary>,
) -> Result<Vec<PoemSummary>, StoreError> {
    let poem_slugs: Vec<String> = items.iter().map(|item| item.slug.clone()).collect();
    let poet_slugs: Vec<String> = items.iter().map(|item| item.poet.slug.clone()).collect();
    let (poems, poets, terms) = tokio::try_join!(
        repo.poem_titles(locale, &poem_slugs),
        repo.poet_texts(locale, &poet_slugs),
        terms(repo, locale, &[TermKind::Meters, TermKind::Eras]),
    )?;
    let texts = Texts {
        poems,
        poets,
        terms,
    };
    Ok(apply_summaries(&texts, items))
}

pub async fn poem(
    repo: &dyn TranslationRepository,
    locale: &str,
    poem: Poem,
) -> Result<(Poem, Option<PoemTranslation>), StoreError> {
    let Some(text) = repo.poem_text(locale, &poem.slug).await? else {
        return Ok((poem, None));
    };
    let poem_slugs: Vec<String> = [&poem.prev, &poem.next, &poem.recension_of]
        .into_iter()
        .flatten()
        .map(|link| link.slug.clone())
        .chain(poem.related.iter().map(|item| item.slug.clone()))
        .collect();
    let poet_slugs: Vec<String> = std::iter::once(poem.poet.slug.clone())
        .chain(poem.related.iter().map(|item| item.poet.slug.clone()))
        .collect();
    let (poems, poets, terms) = tokio::try_join!(
        repo.poem_titles(locale, &poem_slugs),
        repo.poet_texts(locale, &poet_slugs),
        terms(
            repo,
            locale,
            &[
                TermKind::Eras,
                TermKind::Meters,
                TermKind::Themes,
                TermKind::Rhymes,
                TermKind::PoemTypes,
            ],
        ),
    )?;
    let texts = Texts {
        poems,
        poets,
        terms,
    };
    let (poem, translation) = apply_poem(&texts, locale, text, poem);
    Ok((poem, Some(translation)))
}

fn rename_counts(terms: Option<&HashMap<String, TermText>>, counts: &mut [TermCount]) {
    let Some(terms) = terms else {
        return;
    };
    for count in counts {
        if let Some(text) = terms.get(&count.slug) {
            count.name.clone_from(&text.name);
        }
    }
}

pub async fn facets(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut counts: FacetCounts,
) -> Result<FacetCounts, StoreError> {
    let terms = terms(
        repo,
        locale,
        &[TermKind::Meters, TermKind::Rhymes, TermKind::Themes],
    )
    .await?;
    rename_counts(terms.get(&TermKind::Meters), &mut counts.meters);
    rename_counts(terms.get(&TermKind::Rhymes), &mut counts.rhymes);
    rename_counts(terms.get(&TermKind::Themes), &mut counts.themes);
    Ok(counts)
}

pub async fn poet(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut poet: PoetProfile,
) -> Result<(PoetProfile, Option<String>), StoreError> {
    let Some(text) = repo
        .poet_texts(locale, std::slice::from_ref(&poet.slug))
        .await?
        .remove(&poet.slug)
    else {
        return Ok((poet, None));
    };
    let eras = repo.term_texts(locale, TermKind::Eras).await?;
    let original = std::mem::replace(&mut poet.name, text.name);
    poet.nickname = text.nickname;
    poet.bio = text.bio;
    if let Some(era) = eras.get(&poet.era.slug) {
        poet.era.name.clone_from(&era.name);
    }
    Ok((poet, Some(original)))
}

pub async fn poet_listings(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut items: Vec<PoetListing>,
) -> Result<Vec<PoetListing>, StoreError> {
    let slugs: Vec<String> = items.iter().map(|item| item.slug.clone()).collect();
    let texts = repo.poet_texts(locale, &slugs).await?;
    for item in &mut items {
        if let Some(text) = texts.get(&item.slug) {
            item.name.clone_from(&text.name);
        }
    }
    Ok(items)
}

pub async fn feeling_verses(
    repo: &dyn TranslationRepository,
    locale: &str,
    mut items: Vec<FeelingVerse>,
) -> Result<Vec<FeelingVerse>, StoreError> {
    let keys: Vec<(String, i32)> = items
        .iter()
        .map(|item| (item.poem.slug.clone(), item.position))
        .collect();
    let poem_slugs: Vec<String> = items.iter().map(|item| item.poem.slug.clone()).collect();
    let poet_slugs: Vec<String> = items.iter().map(|item| item.poet.slug.clone()).collect();
    let (verses, feelings, poems, poets, terms) = tokio::try_join!(
        repo.verse_texts(locale, &keys),
        repo.feeling_texts(locale),
        repo.poem_titles(locale, &poem_slugs),
        repo.poet_texts(locale, &poet_slugs),
        terms(repo, locale, &[TermKind::Eras]),
    )?;
    let texts = Texts {
        poems,
        poets,
        terms,
    };
    for item in &mut items {
        if let Some(content) = verses.get(&(item.poem.slug.clone(), item.position)) {
            item.parts = content.split('*').map(str::to_string).collect();
        }
        if let Some(feeling) = feelings.get(&item.feeling.slug) {
            item.feeling.name.clone_from(&feeling.name);
        }
        texts.poem_title(&item.poem.slug, &mut item.poem.title);
        texts.poet(&mut item.poet);
        texts.term(TermKind::Eras, &mut item.era);
    }
    Ok(items)
}
