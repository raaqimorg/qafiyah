use std::collections::HashMap;

use crate::database::StoreError;
use crate::features::translations;
use crate::features::translations::repository::TranslationRepository;
use crate::features::translations::types::{WordEndingTranslation, WordEndingTranslationRow};
use crate::features::word_endings::repository::WordEndingRepository;
use crate::features::word_endings::types::{WordEnding, WordEndingSummary, WordEndingWord};
use crate::http::pagination::{Cursor, Page};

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

fn translate_word_ending(
    translation_rows: &HashMap<String, WordEndingTranslationRow>,
    locale: &str,
    ending: &str,
) -> Option<WordEndingTranslation> {
    translation_rows
        .get(ending)
        .map(|row| WordEndingTranslation {
            locale: locale.to_string(),
            label: row.label.clone(),
            description: row.description.clone(),
        })
}

fn translate_word_endings(
    translation_rows: &HashMap<String, WordEndingTranslationRow>,
    locale: &str,
    word_endings: &mut [WordEndingSummary],
) {
    for word_ending in word_endings {
        word_ending.translation =
            translate_word_ending(translation_rows, locale, &word_ending.ending);
    }
}

pub async fn list_word_endings(
    word_endings: &dyn WordEndingRepository,
    translations: &dyn TranslationRepository,
    locale: Option<&str>,
) -> Result<Vec<WordEndingSummary>, StoreError> {
    let mut one_letter_endings = word_endings.list_children(None).await?;
    if let Some(locale) = locale {
        let translation_rows =
            translations::service::list_word_ending_translations(translations, locale).await?;
        translate_word_endings(&translation_rows, locale, &mut one_letter_endings);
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
        let translation_rows =
            translations::service::list_word_ending_translations(translations, locale).await?;
        translation = translate_word_ending(&translation_rows, locale, &summary.ending);
        if translation.is_some() {
            translate_word_endings(&translation_rows, locale, &mut shorter);
            translate_word_endings(&translation_rows, locale, &mut longer);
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
            translations::service::list_meanings(translations, locale, words_to_translate).await?;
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
