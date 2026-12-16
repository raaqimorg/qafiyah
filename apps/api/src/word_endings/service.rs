use std::collections::HashMap;

use crate::database::StoreError;
use crate::http::pagination::{Cursor, Page};
use crate::translations;
use crate::translations::service::TranslationRepository;
use crate::translations::types::{EndingText, EndingTranslation};
use crate::word_endings::repository::WordEndingRepository;
use crate::word_endings::types::{WordEnding, WordEndingSummary, WordEndingWord};

pub const WORD_ENDING_WORDS_PER_PAGE: u32 = 100;

pub fn list_shorter_endings(ending: &str) -> Vec<String> {
    let letters: Vec<char> = ending.chars().collect();
    (1..letters.len())
        .map(|count| {
            letters
                .iter()
                .skip(letters.len().saturating_sub(count))
                .collect()
        })
        .collect()
}

fn word_ending_translation(
    texts: &HashMap<String, EndingText>,
    locale: &str,
    ending: &str,
) -> Option<EndingTranslation> {
    texts.get(ending).map(|text| EndingTranslation {
        locale: locale.to_string(),
        label: text.label.clone(),
        description: text.description.clone(),
    })
}

fn translate_word_endings(
    texts: &HashMap<String, EndingText>,
    locale: &str,
    word_endings: &mut [WordEndingSummary],
) {
    for word_ending in word_endings {
        word_ending.translation = word_ending_translation(texts, locale, &word_ending.ending);
    }
}

pub async fn list_word_endings(
    word_endings: &dyn WordEndingRepository,
    translations: &dyn TranslationRepository,
    locale: Option<&str>,
) -> Result<Vec<WordEndingSummary>, StoreError> {
    let mut one_letter_endings = word_endings.list_children(None).await?;
    if let Some(locale) = locale {
        let texts = translations::service::endings(translations, locale).await?;
        translate_word_endings(&texts, locale, &mut one_letter_endings);
    }
    Ok(one_letter_endings)
}

pub async fn build_word_ending(
    word_endings: &dyn WordEndingRepository,
    translations: &dyn TranslationRepository,
    summary: WordEndingSummary,
    locale: Option<&str>,
) -> Result<WordEnding, StoreError> {
    let shorter_endings = list_shorter_endings(&summary.ending);
    let (mut shorter, mut longer) = tokio::try_join!(
        word_endings.list_by_endings(&shorter_endings),
        word_endings.list_children(Some(&summary.ending)),
    )?;
    shorter.sort_by_key(|word_ending| word_ending.ending.chars().count());
    let mut translation = None;
    if let Some(locale) = locale {
        let texts = translations::service::endings(translations, locale).await?;
        translation = word_ending_translation(&texts, locale, &summary.ending);
        if translation.is_some() {
            translate_word_endings(&texts, locale, &mut shorter);
            translate_word_endings(&texts, locale, &mut longer);
        }
    }
    Ok(WordEnding {
        ending: summary.ending,
        slug: summary.slug,
        word_count: summary.word_count,
        shorter,
        longer,
        translation,
    })
}

pub async fn list_word_ending_words(
    word_endings: &dyn WordEndingRepository,
    translations: &dyn TranslationRepository,
    ending: &str,
    cursor: Option<&Cursor<i32>>,
    locale: Option<&str>,
) -> Result<Page<WordEndingWord, i32>, StoreError> {
    let mut words = word_endings
        .list_words(ending, cursor, WORD_ENDING_WORDS_PER_PAGE)
        .await?;
    if let Some(locale) = locale {
        let words_to_translate = words.items.iter().map(|word| word.word.clone()).collect();
        let meanings =
            translations::service::glosses(translations, locale, words_to_translate).await?;
        for word in &mut words.items {
            word.meaning = meanings.get(&word.word).cloned();
        }
    }
    Ok(words)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shorter_endings_run_from_one_letter_up() {
        assert_eq!(list_shorter_endings("يارة"), ["ة", "رة", "ارة"]);
    }

    #[test]
    fn a_one_letter_ending_has_no_shorter_endings() {
        assert!(list_shorter_endings("ة").is_empty());
    }
}
