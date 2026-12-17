use qafiyah_search::{IndexedPoem, IndexedPoet, StoredPoem, StoredPoet};

use crate::arabic::{fold_for_sort, strip_diacritics};
use crate::corpus::{CorpusPoem, CorpusPoet};

pub(crate) fn to_indexed_poem(poem: CorpusPoem) -> IndexedPoem {
    IndexedPoem {
        id: i64::from(poem.id),
        title: strip_diacritics(&poem.title),
        poet_name: strip_diacritics(&poem.poet_name),
        theme_slug: poem.theme_slug,
        rhyme_slug: poem.rhyme_slug,
        poem_type_slug: poem.poem_type_slug,
        collection_slug: poem.collection_slug,
        collection_name: poem.collection_name,
        poet_poem_count: poem.poet_poem_count,
        primary_id: i64::from(poem.primary_id),
        is_primary: poem.is_primary,
        viewer_count: poem.viewer_count.map(i64::from),
        title_en: poem.title_en,
        poet_name_en: poem.poet_name_en,
        stored: StoredPoem {
            slug: poem.slug,
            title: poem.title,
            content: poem.content,
            poet_name: poem.poet_name,
            poet_slug: poem.poet_slug,
            poet_has_avatar: poem.poet_has_avatar,
            poet_is_anonymous: poem.poet_is_anonymous,
            meter_name: poem.meter_name,
            meter_slug: poem.meter_slug,
            era_name: poem.era_name,
            era_slug: poem.era_slug,
            content_en: poem.content_en,
        },
    }
}

pub(crate) fn to_indexed_poet(poet: CorpusPoet, rules: &[(String, String)]) -> IndexedPoet {
    IndexedPoet {
        name: strip_diacritics(&poet.name),
        nickname: strip_diacritics(&poet.nickname),
        name_en: poet.name_en,
        nickname_en: poet.nickname_en,
        stored: StoredPoet {
            id: i64::from(poet.id),
            slug: poet.slug,
            name_sort: fold_for_sort(&poet.name, rules),
            name: poet.name,
            era_name: poet.era_name,
            era_slug: poet.era_slug,
            poem_count: i64::from(poet.poem_count),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn poem() -> CorpusPoem {
        CorpusPoem {
            id: 7,
            slug: "TnKK".into(),
            title: "قَصِيدَة".into(),
            content: "أ*ب".into(),
            poet_name: "المُتَنَبِّي".into(),
            poet_slug: "yoFB".into(),
            poet_has_avatar: true,
            poet_is_anonymous: false,
            era_name: "عباسي".into(),
            era_slug: "abbasi".into(),
            meter_name: "الطويل".into(),
            meter_slug: "altawil".into(),
            theme_slug: "alnasib".into(),
            rhyme_slug: "meem".into(),
            poem_type_slug: "amudi".into(),
            collection_slug: String::new(),
            collection_name: String::new(),
            poet_poem_count: 0,
            primary_id: 7,
            is_primary: true,
            viewer_count: Some(12),
            title_en: String::new(),
            content_en: String::new(),
            poet_name_en: String::new(),
        }
    }

    fn poet() -> CorpusPoet {
        CorpusPoet {
            id: 3,
            slug: "yoFB".into(),
            name: " أَحْمَد ".into(),
            nickname: "أَمِيرُ الشُّعَرَاء".into(),
            era_name: "عباسي".into(),
            era_slug: "abbasi".into(),
            poem_count: 42,
            name_en: String::new(),
            nickname_en: String::new(),
        }
    }

    fn rules() -> Vec<(String, String)> {
        qafiyah_search::letter_folding_rules().expect("the folding rules")
    }

    #[test]
    fn an_indexed_poem_strips_searchable_text_and_stores_the_original_text() {
        let indexed = to_indexed_poem(poem());
        assert_eq!(indexed.title, "قصيدة");
        assert_eq!(indexed.stored.title, "قَصِيدَة");
        assert_eq!(indexed.poet_name, "المتنبي");
        assert_eq!(indexed.stored.poet_name, "المُتَنَبِّي");
        assert_eq!(
            indexed.stored.content, "أ*ب",
            "content is never stripped in Rust"
        );
        assert_eq!(
            (
                indexed.id,
                indexed.stored.slug.as_str(),
                indexed.collection_slug.as_str()
            ),
            (7, "TnKK", "")
        );
        assert!(indexed.stored.poet_has_avatar);
        assert!(!indexed.stored.poet_is_anonymous);
        assert_eq!(indexed.viewer_count, Some(12));
    }

    #[test]
    fn an_indexed_poem_carries_the_id_of_its_primary_and_whether_it_is_the_primary() {
        let primary = to_indexed_poem(poem());
        assert_eq!((primary.primary_id, primary.is_primary), (7, true));
        let mut variant = poem();
        variant.id = 9;
        variant.primary_id = 7;
        variant.is_primary = false;
        let variant_poem = to_indexed_poem(variant);
        assert_eq!(
            (
                variant_poem.id,
                variant_poem.primary_id,
                variant_poem.is_primary
            ),
            (9, 7, false)
        );
    }

    #[test]
    fn an_indexed_poem_carries_its_poem_type_slug() {
        let mut corpus_poem = poem();
        corpus_poem.poem_type_slug = "hurr".into();
        assert_eq!(to_indexed_poem(corpus_poem).poem_type_slug, "hurr");
    }

    #[test]
    fn an_indexed_poet_folds_the_sort_key_and_trims_it() {
        let indexed = to_indexed_poet(poet(), &rules());
        assert_eq!(indexed.name, " أحمد ");
        assert_eq!(indexed.stored.name_sort, "احمد");
        assert_eq!(indexed.stored.name, " أَحْمَد ");
        assert_eq!(indexed.nickname, "أمير الشعراء");
        assert_eq!(indexed.stored.poem_count, 42);
    }

    #[test]
    fn a_poem_with_empty_content_still_maps() {
        let mut corpus_poem = poem();
        corpus_poem.content = String::new();
        assert_eq!(to_indexed_poem(corpus_poem).stored.content, "");
    }
}
