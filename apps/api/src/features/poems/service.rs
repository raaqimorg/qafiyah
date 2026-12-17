use std::cmp::Reverse;

use crate::features::poems::repository::PoemRepository;
use crate::features::poems::types::{
    Facets, ParsedVerses, Poem, PoemError, PoemFilters, PoemRef, PoemRow, RandomPoemOption,
    RandomPoemRow, VariantSummary,
};
use crate::features::taxonomies::types::TermStats;

pub const POEMS_PER_PAGE: u32 = 30;
pub const MAX_SHARE_TEXT_LENGTH: usize = 280;
pub const MAX_RANDOM_POEM_ATTEMPT_COUNT: u32 = 5;

pub fn parse_verses(stored: &[String]) -> ParsedVerses {
    let verses: Vec<Vec<String>> = stored
        .iter()
        .map(|verse| verse.split('*').map(str::to_string).collect())
        .collect();
    let parts: Vec<&str> = verses.iter().flatten().map(String::as_str).collect();
    ParsedVerses {
        preview: parts
            .iter()
            .take(3)
            .copied()
            .collect::<Vec<&str>>()
            .join(" * "),
        keywords: parts.join(" ").replace(' ', ","),
        verses,
    }
}

fn build_poem(slug: &str, row: PoemRow) -> Result<Poem, PoemError> {
    let variant_of = row.variant_of_id.and_then(|primary_id| {
        row.variants
            .iter()
            .find(|variant| variant.id == primary_id)
            .map(|primary| PoemRef {
                title: primary.title.clone(),
                slug: primary.slug.clone(),
            })
    });
    let variants = row
        .variants
        .into_iter()
        .map(|variant| VariantSummary {
            title: variant.title,
            slug: variant.slug,
            verse_count: variant.verse_count,
            variant_source: variant.variant_source,
        })
        .collect();
    if row.verses.is_empty() {
        return Err(PoemError::MissingVerses);
    }
    let parsed = parse_verses(&row.verses);

    Ok(Poem {
        title: row.title,
        slug: slug.to_string(),
        verses: parsed.verses,
        verse_count: row.verse_count,
        preview: parsed.preview,
        keywords: parsed.keywords,
        poet: row.poet,
        era: row.era,
        meter: row.meter,
        theme: row.theme,
        rhyme: row.rhyme,
        poem_type: row.poem_type,
        variant_source: row.variant_source,
        previous_poem: row.previous_poem,
        next_poem: row.next_poem,
        variant_of,
        variants,
        related_poems: row.related_poems,
        translation: None,
    })
}

pub async fn find_poem_by_slug(
    poems: &dyn PoemRepository,
    slug: &str,
) -> Result<Option<Poem>, PoemError> {
    match poems.find_by_slug(slug).await? {
        Some(row) => build_poem(slug, row).map(Some),
        None => Ok(None),
    }
}

fn terms_with_poems_or_selected(terms: Vec<TermStats>, selected: &[String]) -> Vec<TermStats> {
    let mut kept: Vec<TermStats> = terms
        .into_iter()
        .filter(|term| term.poem_count > 0 || selected.contains(&term.slug))
        .collect();
    kept.sort_by_key(|term| Reverse(term.poem_count));
    kept
}

pub async fn list_facets(
    poems: &dyn PoemRepository,
    filters: &PoemFilters,
) -> Result<Facets, PoemError> {
    let facets = poems
        .list_facets(filters)
        .await?
        .ok_or(PoemError::PoetHidden)?;
    Ok(Facets {
        meters: terms_with_poems_or_selected(facets.meters, &filters.meters),
        rhymes: terms_with_poems_or_selected(facets.rhymes, &filters.rhymes),
        themes: terms_with_poems_or_selected(facets.themes, &filters.themes),
    })
}

#[expect(
    clippy::as_conversions,
    reason = "the float casts stay within a poem's verse count, bounded by a short poem"
)]
#[expect(
    clippy::cast_possible_truncation,
    reason = "the floored roll is at most the verse count"
)]
#[expect(
    clippy::cast_sign_loss,
    reason = "the verse count and roll are non-negative"
)]
fn roll_index(len: usize, roll: f64) -> Option<usize> {
    let last = len.checked_sub(1)?;
    Some(((roll * len as f64).floor() as usize).min(last))
}

fn build_share_text(poem: &RandomPoemRow, roll: f64) -> Option<String> {
    let two_part_verses: Vec<(&str, &str)> = poem
        .verses
        .iter()
        .filter_map(|verse| {
            verse
                .split_once('*')
                .filter(|(_, second)| !second.contains('*'))
        })
        .collect();
    let pick = two_part_verses.get(roll_index(two_part_verses.len(), roll)?)?;
    let share_text = format!("{}\n{}\n\n{}", pick.0, pick.1, poem.poet_name)
        .trim()
        .to_string();
    (share_text.chars().count() <= MAX_SHARE_TEXT_LENGTH).then_some(share_text)
}

async fn get_random_poem_row(poems: &dyn PoemRepository) -> Result<RandomPoemRow, PoemError> {
    poems.find_random().await?.ok_or(PoemError::NoRandomPoem)
}

pub async fn get_random_poem(
    poems: &dyn PoemRepository,
    option: RandomPoemOption,
    roll: f64,
) -> Result<String, PoemError> {
    match option {
        RandomPoemOption::Slug => Ok(get_random_poem_row(poems).await?.slug),
        RandomPoemOption::ShareText => {
            for _ in 0..MAX_RANDOM_POEM_ATTEMPT_COUNT {
                if let Some(share_text) = build_share_text(&get_random_poem_row(poems).await?, roll)
                {
                    return Ok(share_text);
                }
            }
            Err(PoemError::NoRandomPoem)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::poems::types::VariantRow;
    use crate::features::poets::types::PoetRef;
    use crate::features::taxonomies::types::Term;

    fn stored(items: &[&str]) -> Vec<String> {
        items.iter().map(|verse| (*verse).to_string()).collect()
    }

    fn term() -> Term {
        Term {
            name: "Name".into(),
            slug: "name".into(),
        }
    }

    fn poem_row(verses: Vec<String>) -> PoemRow {
        PoemRow {
            title: "Title".into(),
            verse_count: 1,
            variant_source: None,
            variant_of_id: None,
            poet: PoetRef {
                name: "Name".into(),
                slug: "name".into(),
                has_avatar: false,
                is_anonymous: false,
            },
            era: term(),
            meter: term(),
            theme: term(),
            rhyme: term(),
            poem_type: term(),
            verses,
            previous_poem: None,
            next_poem: None,
            variants: Vec::new(),
            related_poems: Vec::new(),
        }
    }

    #[test]
    fn a_poem_and_its_variants_carry_their_variant_sources() {
        let mut poem = poem_row(stored(&["a*b"]));
        poem.variant_source = Some("مصدر".into());
        poem.variants = vec![VariantRow {
            id: 2,
            title: "Title".into(),
            slug: "abcd".into(),
            verse_count: 1,
            variant_source: None,
        }];
        let poem = build_poem("wxyz", poem).expect("a poem");
        assert_eq!(poem.variant_source.as_deref(), Some("مصدر"));
        assert_eq!(poem.variants[0].variant_source, None);
    }

    #[test]
    fn a_variant_links_to_its_primary_poem_among_the_variants() {
        let mut poem = poem_row(stored(&["a*b"]));
        poem.variant_of_id = Some(3);
        poem.variants = [(2, "abcd"), (3, "efgh")]
            .into_iter()
            .map(|(id, slug)| VariantRow {
                id,
                title: format!("Title {slug}"),
                slug: slug.into(),
                verse_count: 1,
                variant_source: None,
            })
            .collect();
        let poem = build_poem("wxyz", poem).expect("a poem");
        let primary = poem.variant_of.expect("a primary poem");
        assert_eq!(primary.slug, "efgh");
        assert_eq!(primary.title, "Title efgh");
    }

    #[test]
    fn each_stored_verse_is_one_entry_holding_its_parts() {
        let parsed = parse_verses(&stored(&["a*b", "c", "d*e"]));
        assert_eq!(
            parsed.verses,
            vec![vec!["a", "b"], vec!["c"], vec!["d", "e"]]
        );
    }

    #[test]
    fn a_one_part_verse_never_shifts_the_verses_after_it() {
        let parsed = parse_verses(&stored(&["a1*a2", "c", "d1*d2", "e1*e2"]));
        assert_eq!(parsed.verses[2], vec!["d1", "d2"]);
        assert_eq!(parsed.verses[3], vec!["e1", "e2"]);
    }

    #[test]
    fn a_verse_with_extra_breaks_keeps_every_part() {
        let parsed = parse_verses(&stored(&["a*b*c"]));
        assert_eq!(parsed.verses, vec![vec!["a", "b", "c"]]);
    }

    #[test]
    fn an_empty_verse_is_one_empty_part() {
        let parsed = parse_verses(&stored(&["a*b", "", "c*d"]));
        assert_eq!(parsed.verses[1], vec![""]);
    }

    #[test]
    fn the_preview_is_the_first_three_parts_and_keywords_are_every_word() {
        let parsed = parse_verses(&stored(&["one two*three", "four", "five*six"]));
        assert_eq!(parsed.preview, "one two * three * four");
        assert_eq!(parsed.keywords, "one,two,three,four,five,six");
    }

    #[test]
    fn turns_every_space_into_a_comma() {
        let parsed = parse_verses(&stored(&["one two*three  four"]));
        assert_eq!(parsed.keywords, "one,two,three,,four");
    }

    fn random_poem(verses: &[&str]) -> RandomPoemRow {
        RandomPoemRow {
            poet_name: "poet".into(),
            verses: stored(verses),
            slug: "slug".into(),
        }
    }

    #[test]
    fn a_share_text_is_always_both_parts_of_one_stored_verse() {
        let poem = random_poem(&["a1*a2", "c", "d1*d2"]);
        for roll in [0.0, 0.5, 0.99] {
            let share_text = build_share_text(&poem, roll).expect("two verses have two parts");
            assert!(
                share_text == "a1\na2\n\npoet" || share_text == "d1\nd2\n\npoet",
                "{share_text}"
            );
        }
        assert_eq!(
            build_share_text(&poem, 0.99).as_deref(),
            Some("d1\nd2\n\npoet")
        );
    }

    #[test]
    fn a_poem_with_no_two_part_verse_has_no_share_text() {
        assert!(build_share_text(&random_poem(&["a", "b"]), 0.0).is_none());
        assert!(build_share_text(&random_poem(&["a*b*c"]), 0.0).is_none());
        assert!(build_share_text(&random_poem(&[]), 0.0).is_none());
    }

    #[test]
    fn the_roll_reaches_every_verse_including_the_last() {
        assert_eq!(roll_index(0, 0.5), None);
        assert_eq!(roll_index(3, 0.0), Some(0));
        assert_eq!(roll_index(3, 0.5), Some(1));
        assert_eq!(roll_index(3, 0.99), Some(2));
        assert_eq!(roll_index(3, 1.0), Some(2));
        for len in 1..20 {
            for step in 0..100 {
                let index = roll_index(len, f64::from(step) / 100.0);
                assert!(index.is_some_and(|index| index < len), "{len} at {step}");
            }
        }
    }

    #[test]
    fn rejects_a_share_text_longer_than_the_cap() {
        let long_part = "a".repeat(MAX_SHARE_TEXT_LENGTH);
        let poem = random_poem(&[&format!("{long_part}*{long_part}")]);
        assert!(build_share_text(&poem, 0.0).is_none());
    }

    #[test]
    fn verse_parsing_never_panics_and_keeps_every_part_in_its_verse() {
        let mut rng = crate::test_support::Rng::new(3);
        let alphabet = ["*", "ا", "ب", " ", "**", "\n", "\u{00a0}", "😀"];
        for _ in 0..3_000 {
            let verse_count = rng.below(6);
            let stored: Vec<String> = (0..verse_count)
                .map(|_| (0..rng.below(12)).map(|_| rng.pick(&alphabet)).collect())
                .collect();
            let parsed = parse_verses(&stored);
            assert_eq!(parsed.verses.len(), stored.len());
            for (entry, verse) in parsed.verses.iter().zip(&stored) {
                assert_eq!(entry.join("*"), *verse);
            }
            let parts: Vec<&str> = stored.iter().flat_map(|verse| verse.split('*')).collect();
            assert_eq!(
                parsed.preview,
                parts
                    .iter()
                    .take(3)
                    .copied()
                    .collect::<Vec<_>>()
                    .join(" * ")
            );
            assert!(!parsed.keywords.contains(' '));
        }
    }

    #[test]
    fn consecutive_delimiters_produce_empty_parts_rather_than_being_collapsed() {
        let parsed = parse_verses(&stored(&["a**b"]));
        assert_eq!(parsed.verses, vec![vec!["a", "", "b"]]);
        assert_eq!(parsed.preview, "a *  * b");
    }

    #[test]
    fn a_share_text_at_exactly_the_cap_is_accepted_and_one_over_is_refused() {
        let part = "ا".repeat(138);
        let at_cap = RandomPoemRow {
            poet_name: "x".into(),
            verses: vec![format!("{part}*{part}")],
            slug: "TnKK".into(),
        };
        let share_text = build_share_text(&at_cap, 0.0).expect("exactly 280 characters");
        assert_eq!(share_text.chars().count(), MAX_SHARE_TEXT_LENGTH);
        let over = RandomPoemRow {
            poet_name: "xy".into(),
            verses: vec![format!("{part}*{part}")],
            slug: "TnKK".into(),
        };
        assert!(build_share_text(&over, 0.0).is_none());
    }

    #[test]
    fn a_share_text_counts_an_emoji_as_one_character() {
        let part = "ا".repeat(138);
        let row = RandomPoemRow {
            poet_name: "\u{1F4DC}".into(),
            verses: vec![format!("{part}*{part}")],
            slug: "TnKK".into(),
        };
        let share_text = build_share_text(&row, 0.0).expect("exactly 280 characters");
        assert_eq!(share_text.chars().count(), MAX_SHARE_TEXT_LENGTH);
    }
}
