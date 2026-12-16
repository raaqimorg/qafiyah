use std::collections::HashSet;

const ALEF: char = '\u{0627}';
const YEH: char = '\u{064A}';
const HEH: char = '\u{0647}';

const PREFIXES: [&str; 7] = ["ال", "وال", "بال", "كال", "فال", "لل", "و"];
const SUFFIXES: [&str; 10] = ["ها", "ان", "ات", "ون", "ين", "يه", "ية", "ه", "ة", "ي"];

const DECIMAL_ZEROS: [u32; 37] = [
    0x0030, 0x0660, 0x06F0, 0x07C0, 0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6,
    0x0D66, 0x0DE6, 0x0E50, 0x0ED0, 0x0F20, 0x1040, 0x1090, 0x17E0, 0x1810, 0x1946, 0x19D0, 0x1A80,
    0x1A90, 0x1B50, 0x1BB0, 0x1C40, 0x1C50, 0xA620, 0xA8D0, 0xA900, 0xA9D0, 0xA9F0, 0xAA50, 0xABF0,
    0xFF10,
];

pub fn is_tashkeel(c: char) -> bool {
    matches!(c, '\u{0610}'..='\u{061A}' | '\u{064B}'..='\u{065F}' | '\u{06D6}'..='\u{06ED}' | '\u{0640}')
}

pub(crate) fn normalize(word: &str) -> String {
    word.chars()
        .filter_map(|letter| match letter {
            '\u{0622}' | '\u{0623}' | '\u{0625}' => Some(ALEF),
            '\u{0649}' => Some(YEH),
            '\u{0629}' => Some(HEH),
            '\u{0640}' | '\u{064B}'..='\u{0652}' => None,
            other => Some(other),
        })
        .collect()
}

pub(crate) fn ascii_digits(word: &str) -> String {
    word.chars()
        .map(|letter| {
            let code = u32::from(letter);
            DECIMAL_ZEROS
                .iter()
                .find(|zero| code >= **zero && code.saturating_sub(**zero) < 10)
                .and_then(|zero| char::from_digit(code.saturating_sub(*zero), 10))
                .unwrap_or(letter)
        })
        .collect()
}

pub(crate) fn is_decimal_digit(letter: char) -> bool {
    let code = u32::from(letter);
    DECIMAL_ZEROS
        .iter()
        .any(|zero| code >= *zero && code.saturating_sub(*zero) < 10)
}

pub(crate) fn lowercase(word: &str) -> String {
    word.chars().flat_map(char::to_lowercase).collect()
}

fn starts_with_checked(letters: &[char], prefix: &[char]) -> bool {
    let long_enough = if prefix.len() == 1 {
        letters.len() >= 4
    } else {
        letters.len() >= prefix.len().saturating_add(2)
    };
    long_enough && letters.starts_with(prefix)
}

fn ends_with_checked(letters: &[char], suffix: &[char]) -> bool {
    letters.len() >= suffix.len().saturating_add(2) && letters.ends_with(suffix)
}

pub(crate) fn light_stem(word: &str) -> String {
    let mut letters: Vec<char> = word.chars().collect();
    for prefix in PREFIXES {
        let prefix: Vec<char> = prefix.chars().collect();
        if starts_with_checked(&letters, &prefix) {
            letters.drain(..prefix.len());
            break;
        }
    }
    for suffix in SUFFIXES {
        let suffix: Vec<char> = suffix.chars().collect();
        if ends_with_checked(&letters, &suffix) {
            letters.truncate(letters.len().saturating_sub(suffix.len()));
        }
    }
    letters.into_iter().collect()
}

pub(crate) fn stopwords() -> HashSet<String> {
    include_str!("../arabic-stopwords.txt")
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .map(str::to_owned)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_light_stemmer_drops_one_prefix_and_every_suffix_that_fits() {
        assert_eq!(light_stem("والكتاب"), "كتاب");
        assert_eq!(light_stem("وقف"), "وقف");
        assert_eq!(light_stem("كتابها"), "كتاب");
        assert_eq!(light_stem("ال"), "ال");
    }

    #[test]
    fn the_normalizer_folds_alef_yeh_and_teh_marbuta_and_drops_the_marks() {
        assert_eq!(normalize("أَحْمَدُ"), "احمد");
        assert_eq!(normalize("مدرسة على"), "مدرسه علي");
    }

    #[test]
    fn digits_of_any_script_become_ascii() {
        assert_eq!(ascii_digits("١٢٣ ۴"), "123 4");
    }
}
