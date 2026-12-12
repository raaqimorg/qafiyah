use async_trait::async_trait;

use crate::domain::StoreError;
use crate::domain::paging::{Cursor, Slice};

pub struct WordEnding {
    pub ending: String,
    pub slug: String,
    pub words_count: i32,
}

pub struct WordEndingWord {
    pub rank: i32,
    pub word: String,
    pub uses: i32,
    pub final_uses: i32,
}

#[async_trait]
pub trait WordEndingRepository: Send + Sync {
    async fn find_by_slug(&self, slug: &str) -> Result<Option<WordEnding>, StoreError>;
    async fn among(&self, endings: &[String]) -> Result<Vec<WordEnding>, StoreError>;
    async fn children(&self, parent: Option<&str>) -> Result<Vec<WordEnding>, StoreError>;
    async fn slugs(&self) -> Result<Vec<String>, StoreError>;
    async fn words(
        &self,
        ending: &str,
        cursor: Option<&Cursor<i32>>,
        page_size: u32,
    ) -> Result<Slice<WordEndingWord, i32>, StoreError>;
}

pub fn shorter_endings(ending: &str) -> Vec<String> {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shorter_endings_run_from_one_letter_up() {
        assert_eq!(shorter_endings("يارة"), ["ة", "رة", "ارة"]);
    }

    #[test]
    fn a_one_letter_ending_has_no_shorter_endings() {
        assert!(shorter_endings("ة").is_empty());
    }
}
