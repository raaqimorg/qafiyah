use crate::database::StoreError;
use crate::features::feelings::repository::FeelingRepository;
use crate::features::feelings::types::{Feeling, FeelingRow, FeelingVerse};
use crate::features::translations;
use crate::features::translations::repository::TranslationRepository;
use crate::features::translations::types::{OriginalName, TermTranslation};
use crate::http::pagination::{Cursor, Page};

pub const FEELING_VERSES_PER_PAGE: u32 = 30;

fn depth_first<'a>(rows: &'a [FeelingRow], parent_id: Option<i32>, out: &mut Vec<&'a FeelingRow>) {
    let mut children: Vec<&FeelingRow> = rows
        .iter()
        .filter(|row| row.parent_id == parent_id)
        .collect();
    children.sort_by_key(|row| row.sort_order);
    for child in children {
        out.push(child);
        depth_first(rows, Some(child.id), out);
    }
}

pub fn build_feeling_tree(rows: &[FeelingRow]) -> Vec<Feeling> {
    let mut ordered = Vec::new();
    depth_first(rows, None, &mut ordered);
    ordered
        .into_iter()
        .filter(|row| row.verse_count > 0)
        .map(|row| Feeling {
            id: row.id,
            name: row.name.clone(),
            slug: row.slug.clone(),
            wheel_name: row.wheel_name.clone(),
            parent_slug: row
                .parent_id
                .and_then(|parent_id| rows.iter().find(|other| other.id == parent_id))
                .map(|parent| parent.slug.clone()),
            verse_count: row.verse_count,
            translation: None,
        })
        .collect()
}

pub async fn list_feelings(
    feelings: &dyn FeelingRepository,
    translations: &dyn TranslationRepository,
    locale: Option<&str>,
) -> Result<Vec<Feeling>, StoreError> {
    let rows = feelings.list().await?;
    let mut tree = build_feeling_tree(&rows);
    let Some(locale) = locale else {
        return Ok(tree);
    };
    let translated = translations::service::list_feeling_translations(translations, locale).await?;
    for feeling in &mut tree {
        if let Some(row) = translated.get(&feeling.slug) {
            let original = std::mem::replace(&mut feeling.name, row.name.clone());
            feeling.translation = Some(TermTranslation {
                locale: locale.to_string(),
                description: row.description.clone(),
                original: OriginalName { name: original },
            });
        }
    }
    Ok(tree)
}

pub async fn find_feeling_by_slug(
    feelings: &dyn FeelingRepository,
    translations: &dyn TranslationRepository,
    slug: &str,
    locale: Option<&str>,
) -> Result<Option<Feeling>, StoreError> {
    Ok(list_feelings(feelings, translations, locale)
        .await?
        .into_iter()
        .find(|feeling| feeling.slug == slug))
}

pub async fn list_feeling_verses(
    feelings: &dyn FeelingRepository,
    translations: &dyn TranslationRepository,
    feeling: &Feeling,
    cursor: Option<&Cursor<i32>>,
    locale: Option<&str>,
) -> Result<Page<FeelingVerse, i32>, StoreError> {
    let mut verses = feelings
        .list_verses(feeling.id, cursor, FEELING_VERSES_PER_PAGE)
        .await?;
    if let Some(locale) = locale {
        verses.items =
            translations::service::translate_feeling_verses(translations, locale, verses.items)
                .await?;
    }
    Ok(verses)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(id: i32, parent_id: Option<i32>, slug: &str, sort_order: i32) -> FeelingRow {
        FeelingRow {
            id,
            parent_id,
            slug: slug.into(),
            name: slug.into(),
            wheel_name: None,
            sort_order,
            verse_count: 0,
        }
    }

    fn counted(counts: &[(i32, i32)]) -> Vec<FeelingRow> {
        rows()
            .into_iter()
            .map(|row| FeelingRow {
                verse_count: counts
                    .iter()
                    .find(|(id, _)| *id == row.id)
                    .map_or(0, |(_, count)| *count),
                ..row
            })
            .collect()
    }

    fn rows() -> Vec<FeelingRow> {
        vec![
            row(4, Some(1), "lonely", 2),
            row(1, None, "sad", 2),
            row(5, Some(4), "isolated", 1),
            row(2, None, "happy", 1),
            row(3, Some(1), "hurt", 1),
        ]
    }

    fn slugs(feelings: Vec<Feeling>) -> Vec<String> {
        feelings.into_iter().map(|feeling| feeling.slug).collect()
    }

    #[test]
    fn feelings_come_depth_first_with_siblings_in_their_order() {
        let counts = [(1, 1), (2, 1), (3, 1), (4, 1), (5, 1)];
        assert_eq!(
            slugs(build_feeling_tree(&counted(&counts))),
            vec!["happy", "sad", "hurt", "lonely", "isolated"]
        );
    }

    #[test]
    fn a_feeling_carries_its_branch_count_and_names_its_parent() {
        let counts = [(1, 15), (2, 4), (3, 2), (4, 13), (5, 10)];
        let tree = build_feeling_tree(&counted(&counts));
        let find = |slug: &str| {
            tree.iter()
                .find(|feeling| feeling.slug == slug)
                .map(|feeling| (feeling.verse_count, feeling.parent_slug.clone()))
        };
        assert_eq!(find("sad"), Some((15, None)));
        assert_eq!(find("lonely"), Some((13, Some("sad".into()))));
        assert_eq!(find("happy"), Some((4, None)));
    }

    #[test]
    fn a_feeling_with_no_verses_is_left_out() {
        let counts = [(1, 3), (3, 3), (4, 0)];
        assert_eq!(
            slugs(build_feeling_tree(&counted(&counts))),
            vec!["sad", "hurt"]
        );
    }
}
