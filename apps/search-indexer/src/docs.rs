use serde::Serialize;

use crate::arabic::{fold_for_sort, strip_diacritics};

pub(crate) struct CorpusPoem {
    pub id: i32,
    pub slug: String,
    pub title: String,
    pub content: String,
    pub poet_name: String,
    pub poet_slug: String,
    pub poet_has_avatar: bool,
    pub poet_is_anonymous: bool,
    pub era_name: String,
    pub era_slug: String,
    pub meter_name: String,
    pub meter_slug: String,
    pub theme_slug: String,
    pub rhyme_slug: String,
    pub poem_type_slug: String,
    pub collection_slug: String,
    pub collection_name: String,
    pub poet_poems_count: i64,
    pub primary_id: i32,
    pub is_primary: bool,
    pub viewers: Option<i32>,
    pub title_en: String,
    pub content_en: String,
    pub poet_name_en: String,
}

pub(crate) struct CorpusPoet {
    pub id: i32,
    pub slug: String,
    pub name: String,
    pub nickname: String,
    pub era_name: String,
    pub era_slug: String,
    pub poems_count: i32,
    pub name_en: String,
    pub nickname_en: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PoemDoc {
    pub id: i32,
    pub slug: String,
    pub title: String,
    pub content: String,
    pub poet_name: String,
    pub title_display: String,
    pub poet_name_display: String,
    pub poet_slug: String,
    pub poet_has_avatar: bool,
    pub poet_is_anonymous: bool,
    pub era_slug: String,
    pub era_name: String,
    pub meter_slug: String,
    pub meter_name: String,
    pub theme_slug: String,
    pub rhyme_slug: String,
    pub poem_type_slug: String,
    pub collection_slug: String,
    pub collection_name: String,
    pub poet_poems_count: i64,
    pub primary_id: i32,
    pub is_primary: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub viewers: Option<i32>,
    pub title_en: String,
    pub content_en: String,
    pub poet_name_en: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PoetDoc {
    pub id: i32,
    pub slug: String,
    pub name: String,
    pub nickname: String,
    pub name_display: String,
    pub name_sort: String,
    pub poems_count: i32,
    pub era_slug: String,
    pub era_name: String,
    pub name_en: String,
    pub nickname_en: String,
}

pub(crate) fn to_poem_doc(src: CorpusPoem) -> PoemDoc {
    PoemDoc {
        id: src.id,
        slug: src.slug,
        title: strip_diacritics(&src.title),
        content: src.content,
        poet_name: strip_diacritics(&src.poet_name),
        title_display: src.title,
        poet_name_display: src.poet_name,
        poet_slug: src.poet_slug,
        poet_has_avatar: src.poet_has_avatar,
        poet_is_anonymous: src.poet_is_anonymous,
        era_slug: src.era_slug,
        era_name: src.era_name,
        meter_slug: src.meter_slug,
        meter_name: src.meter_name,
        theme_slug: src.theme_slug,
        rhyme_slug: src.rhyme_slug,
        poem_type_slug: src.poem_type_slug,
        collection_slug: src.collection_slug,
        collection_name: src.collection_name,
        poet_poems_count: src.poet_poems_count,
        primary_id: src.primary_id,
        is_primary: src.is_primary,
        viewers: src.viewers,
        title_en: src.title_en,
        content_en: src.content_en,
        poet_name_en: src.poet_name_en,
    }
}

pub(crate) fn to_poet_doc(src: CorpusPoet, rules: &[(String, String)]) -> PoetDoc {
    PoetDoc {
        id: src.id,
        slug: src.slug,
        name: strip_diacritics(&src.name),
        nickname: strip_diacritics(&src.nickname),
        name_sort: fold_for_sort(&src.name, rules),
        name_display: src.name,
        poems_count: src.poems_count,
        era_slug: src.era_slug,
        era_name: src.era_name,
        name_en: src.name_en,
        nickname_en: src.nickname_en,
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
            poet_poems_count: 0,
            primary_id: 7,
            is_primary: true,
            viewers: Some(12),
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
            poems_count: 42,
            name_en: String::new(),
            nickname_en: String::new(),
        }
    }

    fn rules() -> Vec<(String, String)> {
        qafiyah_search::folding_rules().expect("the folding rules")
    }

    #[test]
    fn a_poem_document_strips_searchable_text_and_keeps_the_originals_for_display() {
        let doc = to_poem_doc(poem());
        assert_eq!(doc.title, "قصيدة");
        assert_eq!(doc.title_display, "قَصِيدَة");
        assert_eq!(doc.poet_name, "المتنبي");
        assert_eq!(doc.poet_name_display, "المُتَنَبِّي");
        assert_eq!(doc.content, "أ*ب", "content is never stripped in Rust");
        assert_eq!(
            (doc.id, doc.slug.as_str(), doc.collection_slug.as_str()),
            (7, "TnKK", "")
        );
        assert!(doc.poet_has_avatar);
        assert!(!doc.poet_is_anonymous);
    }

    #[test]
    fn a_poem_document_carries_the_id_of_its_primary_and_whether_it_is_the_primary() {
        let primary = to_poem_doc(poem());
        assert_eq!((primary.primary_id, primary.is_primary), (7, true));
        let mut variant = poem();
        variant.id = 9;
        variant.primary_id = 7;
        variant.is_primary = false;
        let variant_poem = to_poem_doc(variant);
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
    fn a_poem_document_carries_its_verse_form_slug() {
        let mut source = poem();
        source.poem_type_slug = "hurr".into();
        assert_eq!(to_poem_doc(source).poem_type_slug, "hurr");
    }

    #[test]
    fn a_poet_document_folds_the_sort_key_and_trims_it() {
        let doc = to_poet_doc(poet(), &rules());
        assert_eq!(doc.name, " أحمد ");
        assert_eq!(doc.name_sort, "احمد");
        assert_eq!(doc.name_display, " أَحْمَد ");
        assert_eq!(doc.nickname, "أمير الشعراء");
        assert_eq!(doc.poems_count, 42);
    }

    #[test]
    fn a_poem_nobody_viewed_leaves_out_its_viewer_count() {
        let mut source = poem();
        source.viewers = None;
        let doc = serde_json::to_value(to_poem_doc(source)).expect("json");
        assert!(doc.get("viewers").is_none());
        assert_eq!(
            serde_json::to_value(to_poem_doc(poem())).expect("json")["viewers"],
            12
        );
    }

    #[test]
    fn a_poem_with_empty_content_still_maps() {
        let mut source = poem();
        source.content = String::new();
        assert_eq!(to_poem_doc(source).content, "");
    }
}
