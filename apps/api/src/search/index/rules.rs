use qafiyah_search::is_diacritic_or_tatweel;

pub(crate) mod tier {
    pub(crate) const WHOLE_TITLE: i64 = 32768;
    pub(crate) const NAMED_COLLECTION: i64 = WHOLE_TITLE * 1024;
    pub(crate) const WHOLE_POET_NAME: i64 = NAMED_COLLECTION;
    pub(crate) const TITLE_EXACT: i64 = TITLE_START + TITLE_START / 10;
    pub(crate) const TITLE_START: i64 = WHOLE_TITLE * 64;
    pub(crate) const WORD_OF_POET_NAME: i64 = TITLE_START / 2;
    pub(crate) const NORMALIZED_PHRASE: i64 = 4096;
    pub(crate) const STEM_PHRASE: i64 = 512;
    pub(crate) const FUZZY_PHRASE: i64 = NORMALIZED_PHRASE;
    pub(crate) const WORD_PAIR: i64 = STEM_PHRASE;
    pub(crate) const NORMALIZED_ALL: i64 = 64;
    pub(crate) const STEM_ALL: i64 = 8;
    pub(crate) const NORMALIZED_MOST: i64 = 4;
    pub(crate) const STEM_SOME: i64 = 1;
}
pub(crate) mod poet_boost {
    pub(crate) const EXACT: i64 = 12;
    pub(crate) const PHRASE: i64 = 6;
    pub(crate) const STEMMED: i64 = 3;
    pub(crate) const PREFIX: i64 = 2;
    pub(crate) const FUZZY: i64 = 1;
}

pub(crate) const RECALL_FLOOR: &str = "2<75%";

pub(crate) const ALL_BUT_ONE: &str = "2<-1";

pub(crate) const WHOLE_POET_NAME_MIN_WORDS: usize = 2;

pub(crate) const ONE_WORD_POET_MIN_POEM_COUNT: i64 = 100;

pub(crate) const FUZZY_WORD_MIN_LETTERS: usize = 5;

pub(crate) const WORD_PAIRS_MIN_WORDS: usize = 6;

pub(crate) const WORD_PAIRS_ONE_WRONG_WORD_BREAKS: usize = 2;

pub(crate) const NAMED_COLLECTION_WORDS: &str = "-1";

pub(crate) const NAMED_COLLECTION_AND_POET_WORDS: &str = "-1";

pub(crate) const CLASSICAL_ERA_WEIGHT: f64 = 1.1;

pub(crate) const VARIANT_WEIGHT: f64 = 0.5;

pub(crate) const TYPED_HAMZA_WEIGHT: f64 = 32.0;

pub(crate) const POPULARITY_WEIGHT: f64 = 2.0;

pub(crate) const POPULARITY_PIVOT: f64 = 20.0;

pub(crate) const STANDALONE_HAMZA: char = 'ء';

pub(crate) const HAMZA_FORMS: [char; 6] = ['ء', 'أ', 'إ', 'آ', 'ؤ', 'ئ'];

pub(crate) const VERBATIM_MIN_WORDS: usize = 3;

pub(crate) const FIRST_LETTER_TYPO_MIN_WORDS: usize = 2;

pub(crate) const VERBATIM_FLOOR: f64 = 100_000_000.0;

pub(crate) const VERBATIM_ERA_STEP: f64 = 1_000_000.0;

pub(crate) const VERBATIM_TIE_BREAKER: f64 = 0.01;

pub(crate) const RESPACED_SHARE: i64 = 2;

pub(crate) const LEADING_REQUEST_WORDS: [&str; 11] = [
    "قصيده",
    "القصيده",
    "قصائد",
    "ابيات",
    "شعر",
    "اشعار",
    "ديوان",
    "الشاعر",
    "كلمات",
    "شرح",
    "للشاعر",
];

pub(crate) const REQUEST_WORD_ANYWHERE: &str = "للشاعر";

pub(crate) const ABOUT_WORD_AFTER_A_REQUEST_WORD: &str = "عن";

pub(crate) const POET_POPULARITY_FACTOR: f64 = 0.01;

pub(crate) fn hamza_words(query: &str) -> Vec<&str> {
    query
        .split_whitespace()
        .filter(|word| word.contains(HAMZA_FORMS))
        .collect()
}

pub(crate) fn folded(word: &str) -> String {
    word.chars()
        .filter(|c| !is_diacritic_or_tatweel(*c) && *c != '\u{0670}')
        .map(|c| match c {
            'أ' | 'إ' | 'آ' | 'ٱ' => 'ا',
            'ة' => 'ه',
            'ى' => 'ي',
            other => other,
        })
        .collect()
}

pub(crate) fn without_request_words(query: &str) -> String {
    let mut words: Vec<&str> = query.split_whitespace().collect();
    while words.len() > 1
        && words
            .first()
            .is_some_and(|word| LEADING_REQUEST_WORDS.contains(&folded(word).as_str()))
    {
        words.remove(0);
    }
    if words.len() > 1 {
        words.retain(|word| folded(word) != REQUEST_WORD_ANYWHERE);
    }
    words.join(" ")
}

pub(crate) fn topic_after_about_word(query: &str) -> Option<&str> {
    let (first, topic) = query.split_once(' ')?;
    (folded(first) == ABOUT_WORD_AFTER_A_REQUEST_WORD).then_some(topic)
}

pub(crate) fn word_count(query: &str) -> usize {
    query
        .split_whitespace()
        .filter(|word| word.chars().any(char::is_alphanumeric))
        .count()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_words_before_the_searched_words_are_dropped() {
        assert_eq!(without_request_words("قصيدة الخيل والليل"), "الخيل والليل");
        assert_eq!(without_request_words("قَصِيدَةُ بانت سعاد"), "بانت سعاد");
        assert_eq!(without_request_words("ابيات شعر عن الام"), "عن الام");
        assert_eq!(
            without_request_words("قصيدة الايدي الماهرة للشاعر عبد العزيز عتيق"),
            "الايدي الماهرة عبد العزيز عتيق"
        );
    }

    #[test]
    fn a_collection_word_is_searched_not_dropped() {
        assert_eq!(
            without_request_words("معلقة امرئ القيس"),
            "معلقة امرئ القيس"
        );
    }

    #[test]
    fn a_request_word_stays_when_it_is_the_whole_query_or_inside_the_words() {
        assert_eq!(without_request_words("قصيدة"), "قصيدة");
        assert_eq!(without_request_words("شعر ديوان"), "ديوان");
        assert_eq!(without_request_words("ألا ليت شعري"), "ألا ليت شعري");
        assert_eq!(without_request_words("الخيل قصيدة"), "الخيل قصيدة");
    }

    #[test]
    fn the_word_about_after_a_request_word_leaves_only_the_subject() {
        assert_eq!(topic_after_about_word("عن الام"), Some("الام"));
        assert_eq!(
            topic_after_about_word("عَنِ الوطن الغالي"),
            Some("الوطن الغالي")
        );
        assert_eq!(topic_after_about_word("عن"), None);
        assert_eq!(topic_after_about_word("الام عن"), None);
    }
}
