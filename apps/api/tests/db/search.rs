use axum::http::StatusCode;
use reqwest::Method;
use serde_json::{Value, json};

use qafiyah_api::cursor;
use qafiyah_api::domain::search::{
    PoemSearchParams, PoetListParams, PoetPosition, PoetSearchParams, SearchIndex,
};
use qafiyah_api::es::client::Es;
use qafiyah_api::es::query::poem_search_body;

use crate::{Harness, admin, harness};

fn poem(id: i32, slug: &str, title: &str, content: &str) -> Value {
    json!({
        "id": id, "slug": slug, "title": title, "content": content,
        "titleDisplay": title, "poetName": "شاعر", "poetNameDisplay": "شاعر",
        "poetSlug": "Pppp", "poetHasAvatar": false, "poetIsAnonymous": false,
        "eraSlug": "hadith", "eraName": "حديث", "meterSlug": "altawil", "meterName": "الطويل",
        "themeSlug": "alnasib", "rhymeSlug": "meem", "poemTypeSlug": "amudi", "collectionSlug": "",
        "primaryId": id, "isPrimary": true,
    })
}

async fn poem_hits(es: &Es, index: &str, q: &str) -> Vec<Value> {
    searched_poems(es, index, q, false).await
}

#[expect(clippy::expect_used, reason = "a failed search is a failed test")]
async fn searched_poems(es: &Es, index: &str, q: &str, exact: bool) -> Vec<Value> {
    let body = poem_search_body(&PoemSearchParams {
        q: q.into(),
        exact,
        ..PoemSearchParams::default()
    });
    let response: Value = es.search(index, &body).await.expect("a search");
    response
        .get("hits")
        .and_then(|hits| hits.get("hits"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

fn slugs(hits: &[Value]) -> Vec<String> {
    hits.iter()
        .filter_map(|hit| {
            hit.get("_source")
                .and_then(|source| source.get("slug"))
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .collect()
}

fn encoded(q: &str) -> String {
    form_urlencoded::byte_serialize(q.as_bytes()).collect()
}

fn poet_slugs(list: Option<&Value>) -> Vec<String> {
    list.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|poet| poet.get("slug").and_then(Value::as_str).map(str::to_string))
        .collect()
}

async fn searched_poets(h: &Harness, q: &str) -> Vec<String> {
    let sent = h
        .get(&format!("/v1/search?types=poets&q={}", encoded(q)))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{q}: {}", sent.body);
    poet_slugs(sent.json().get("poets").and_then(|poets| poets.get("data")))
}

async fn listed_poets(h: &Harness, q: &str) -> Vec<String> {
    let sent = h.get(&format!("/v1/poets?q={}", encoded(q))).await;
    assert_eq!(sent.status, StatusCode::OK, "{q}: {}", sent.body);
    poet_slugs(sent.json().get("data"))
}

async fn assert_first_poet(h: &Harness, q: &str, slug: &str) {
    assert_eq!(
        searched_poets(h, q).await.first().map(String::as_str),
        Some(slug),
        "search: {q}"
    );
    assert_eq!(
        listed_poets(h, q).await.first().map(String::as_str),
        Some(slug),
        "poets list: {q}"
    );
}

const FILLER_WORDS: [&str; 10] = [
    "الليل",
    "القمر",
    "النجوم",
    "الربيع",
    "السحاب",
    "المطر",
    "الريح",
    "الصحراء",
    "النخيل",
    "الطريق",
];

fn filler() -> Vec<Value> {
    (100..120)
        .zip(FILLER_WORDS.iter().cycle())
        .zip([true, false].iter().cycle())
        .map(|((id, word), particles)| {
            let content = if *particles {
                format!("يا {word} لي عندك وعد*أطل {word} لها على الدار")
            } else {
                format!("يا {word} من بعيد*أطل {word} على الدار")
            };
            poem(
                id,
                &format!("F{id}"),
                &format!("{word} وحيدا {id}"),
                &content,
            )
        })
        .collect()
}

#[tokio::test]
async fn the_words_as_typed_in_a_poem_outrank_one_stemmed_word_in_another_title() {
    let Some(admin) = admin() else {
        return;
    };
    let mut docs = vec![
        poem(
            1,
            "Aaaa",
            "سرى الطيف ليلا فاستهام فؤادي",
            "سرى الطيف ليلا فاستهام فؤادي*وطال على طول البعاد سهادي\nمن لي لها والدار تنأى بأهلها*ومن لي بقلب لا يذوب ودادي",
        ),
        poem(
            2,
            "Bbbb",
            "ما لي وللرقباء ما لي",
            "ما لي وللرقباء ما لي\nإذ لا اصطبار لها على\nمرض وحال دون حال",
        ),
    ];
    docs.extend(filler());
    admin
        .with_poems(&docs, |es, index| async move {
            let found = slugs(&poem_hits(&es, &index, "من لي لها").await);
            assert_eq!(found.first().map(String::as_str), Some("Aaaa"), "{found:?}");
        })
        .await;
}

fn by_poet(doc: Value, name: &str) -> Value {
    let mut doc = doc;
    if let Some(fields) = doc.as_object_mut() {
        fields.insert("poetName".into(), json!(name));
        fields.insert("poetNameDisplay".into(), json!(name));
    }
    doc
}

#[tokio::test]
async fn asking_for_the_poems_of_a_poet_ranks_that_poets_poems_above_poems_that_name_the_poet() {
    let Some(admin) = admin() else {
        return;
    };
    let mut docs = vec![
        by_poet(
            poem(
                1,
                "Drws",
                "على هذه الأرض",
                "على هذه الأرض ما يستحق الحياة*تردد إبريل",
            ),
            "محمود درويش",
        ),
        poem(
            2,
            "Rtha",
            "محمود درويش",
            "يا محمود درويش يا شاعر الأرض*سلام على محمود درويش",
        ),
    ];
    docs.extend(filler());
    admin
        .with_poems(&docs, |es, index| async move {
            for q in ["قصائد محمود درويش", "شعر محمود درويش"] {
                let found = slugs(&poem_hits(&es, &index, q).await);
                assert_eq!(
                    found.first().map(String::as_str),
                    Some("Drws"),
                    "{q}: {found:?}"
                );
            }
        })
        .await;
}

#[tokio::test]
async fn a_poem_search_that_names_the_poet_beside_words_of_the_line_finds_that_poets_poem_first() {
    let Some(admin) = admin() else {
        return;
    };
    let mut docs = vec![
        by_poet(
            poem(
                1,
                "Mtnb",
                "واحر قلباه ممن قلبه شبم",
                "واحر قلباه ممن قلبه شبم*ومن بجسمي وحالي عنده سقم\nالخيل والليل والبيداء تعرفني*والسيف والرمح والقرطاس والقلم",
            ),
            "المتنبي",
        ),
        poem(
            2,
            "Qwtd",
            "الخيل والليل",
            "الخيل والليل والبيداء تعرفني*وأنا الذي جاوزت حد المدى",
        ),
    ];
    docs.extend(filler());
    admin
        .with_poems(&docs, |es, index| async move {
            for q in [
                "المتنبي الخيل والليل",
                "الخيل والليل المتنبي",
                "شعر المتنبي الخيل",
                "قصيدة المتنبي الخيل والليل",
            ] {
                let found = slugs(&poem_hits(&es, &index, q).await);
                assert_eq!(
                    found.first().map(String::as_str),
                    Some("Mtnb"),
                    "{q}: {found:?}"
                );
            }
        })
        .await;
}

#[tokio::test]
async fn a_line_with_one_word_misremembered_ranks_the_poem_holding_all_the_other_words_first() {
    let Some(admin) = admin() else {
        return;
    };
    let mut docs = vec![
        poem(
            1,
            "Rayb",
            "ألا ليت شعري هل أبيتن ليلة",
            "ألا ليت شعري هل أبيتن ليلة*بجنب الغضا أزجي القلاص النواجيا\nفليت الغضا لم يقطع الركب عرضه*وليت الغضا ماشى الركاب لياليا\nلقد كان في أهل الغضا لو دنا الغضا*مزار ولكن الغضا ليس دانيا\nتذكرت من يبكي علي فلم أجد*سوى السيف والرمح الرديني باكيا",
        ),
        poem(
            2,
            "Jurh",
            "ألا ليت شعري هل أبيتن ليلة",
            "ألا ليت شعري هل أبيتن ليلة*وأهلي معي بالمأزمين حلول",
        ),
        poem(
            3,
            "Zawz",
            "ألا ليت شعري هل أبيتن ليلة",
            "ألا ليت شعري هل أبيتن ليلة*وليس لخوافي علي سبيل",
        ),
    ];
    docs.extend(filler());
    admin
        .with_poems(&docs, |es, index| async move {
            let q = "ألا ليت شعري هل أبيتن ليلة بجنب الغضى";
            let found = slugs(&poem_hits(&es, &index, q).await);
            assert_eq!(found.first().map(String::as_str), Some("Rayb"), "{found:?}");
        })
        .await;
}

#[tokio::test]
async fn a_word_with_a_particle_or_pronoun_attached_finds_the_poem_holding_the_bare_word() {
    let Some(admin) = admin() else {
        return;
    };
    let mut docs = vec![
        poem(
            1,
            "Qlbi",
            "أشكو إليك",
            "أشكو إليك هوى في القلوب مقيما*ويح قلبي من الهوى ما أقاسي",
        ),
        poem(
            2,
            "Dyar",
            "وقفت على الديار",
            "وقفت على الديار أسائلها*ودمعي في الديار سجام",
        ),
    ];
    docs.extend(filler());
    admin
        .with_poems(&docs, |es, index| async move {
            for q in ["قلوبهم", "فقلبي", "بقلوبكم"] {
                let found = slugs(&poem_hits(&es, &index, q).await);
                assert_eq!(
                    found.first().map(String::as_str),
                    Some("Qlbi"),
                    "{q}: {found:?}"
                );
            }
            let found = slugs(&poem_hits(&es, &index, "وديارنا").await);
            assert_eq!(found.first().map(String::as_str), Some("Dyar"), "{found:?}");
        })
        .await;
}

#[tokio::test]
async fn a_typo_in_the_first_letter_of_a_poet_name_finds_the_poet_only_beside_another_word() {
    let Some(h) = harness().await else {
        return;
    };
    assert_first_poet(&h, "غنترة بن شداد", "imHZ").await;
    assert_first_poet(&h, "ذهير بن أبي سلمى", "PAKT").await;
    assert_eq!(searched_poets(&h, "غنترة").await, Vec::<String>::new());
}

#[tokio::test]
async fn a_request_word_before_a_poet_name_still_finds_the_poet() {
    let Some(h) = harness().await else {
        return;
    };
    assert_first_poet(&h, "شعر عنترة بن شداد", "imHZ").await;
    assert_first_poet(&h, "قصائد الشاعر زهير بن أبي سلمى", "PAKT").await;
}

#[tokio::test]
async fn a_one_letter_typo_in_a_poet_name_still_finds_the_poet() {
    let Some(h) = harness().await else {
        return;
    };
    assert_first_poet(&h, "عنترة بن شداذ", "imHZ").await;
    assert_first_poet(&h, "عمرو بن كلسوم", "qdtv").await;
}

#[tokio::test]
async fn a_three_letter_word_is_not_stretched_to_a_poet_name_by_a_typo() {
    let Some(h) = harness().await else {
        return;
    };
    assert_eq!(searched_poets(&h, "موت").await, Vec::<String>::new());
    assert_eq!(listed_poets(&h, "موت").await, Vec::<String>::new());
}

#[tokio::test]
async fn a_line_of_verse_lists_no_poet() {
    let Some(h) = harness().await else {
        return;
    };
    for q in [
        "قفا نبك من ذكرى حبيب ومنزل",
        "الخيل والليل والبيداء تعرفني",
        "على قدر أهل العزم",
    ] {
        assert!(searched_poets(&h, q).await.is_empty(), "{q}");
    }
}

#[tokio::test]
async fn the_inflected_and_contracted_forms_of_a_name_find_the_same_poet() {
    let Some(h) = harness().await else {
        return;
    };
    for (q, slug) in [
        ("امرئ القيس", "iNUk"),
        ("امرأ القيس", "iNUk"),
        ("عنترة ابن شداد", "imHZ"),
        ("ذي الإصبع العدواني", "ndfb"),
    ] {
        assert_first_poet(&h, q, slug).await;
    }
}

#[tokio::test]
async fn a_name_written_joined_finds_the_poet_whose_name_is_written_apart() {
    let Some(h) = harness().await else {
        return;
    };
    assert_first_poet(&h, "عبدالله بن العجلان النهدي", "FzZx").await;
    assert_first_poet(&h, "أبوقحفان", "PGxq").await;
    assert_first_poet(&h, "عنترةبنشداد", "imHZ").await;
}

#[tokio::test]
async fn a_word_carrying_a_mark_the_folding_leaves_is_found_by_its_bare_letters_and_highlighted_whole()
 {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [
        poem(1, "Cccc", "لا تبتئس", "قال الْحٓرُّ لا تبتئسْ*فإن الدهر ذو غير"),
        poem(2, "Dddd", "سرى الطيف", "سرى الطيف ليلا*فاستهام فؤادي"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let hits = poem_hits(&es, &index, "الحر").await;
            let first = hits.first().expect("the poem holding الْحٓرُّ");
            assert_eq!(first["_source"]["slug"], "Cccc");
            assert_eq!(
                first["highlight"]["content"][0],
                "قال <mark>الْحٓرُّ</mark> لا تبتئسْ*فإن الدهر ذو غير"
            );
        })
        .await;
}

fn searching(es: Es, index: String) -> Es {
    let mut es = es;
    es.poems_alias = index;
    es
}

#[expect(clippy::expect_used, reason = "a failed search is a failed test")]
async fn shown_snippets(es: &Es, q: &str, exact: bool) -> Vec<String> {
    es.search_poems(&PoemSearchParams {
        q: q.into(),
        exact,
        ..PoemSearchParams::default()
    })
    .await
    .expect("a search")
    .hits
    .into_iter()
    .map(|hit| hit.snippet)
    .collect()
}

const OPENING_VERSE: &str = "سرى الطيف في الظلام*فاستهام فؤادي";

#[tokio::test]
async fn a_word_deep_in_a_long_poem_is_highlighted_from_stored_offsets_whatever_search_finds_it() {
    let Some(admin) = admin() else {
        return;
    };
    let filler = "سرى الطيف في الظلام فاستهام فؤادي*وطال على طول البعاد سهادي\n".repeat(20);
    let docs = [poem(
        1,
        "Long",
        "سرى الطيف",
        &format!("{filler}شربت ماء الغدير*ووقفت على الأطلال والليل ساكن"),
    )];
    let reanalysis_cap = json!({ "index.highlight.max_analyzed_offset": 40 });
    admin
        .with_poems_and_settings(&docs, &reanalysis_cap, |es, index| async move {
            let es = searching(es, index);
            for (q, exact, shown) in [
                (
                    "الأطلال",
                    false,
                    "شربت ماء الغدير*ووقفت على <mark>الأطلال</mark> والليل ساكن",
                ),
                (
                    "ليل",
                    false,
                    "شربت ماء الغدير*ووقفت على الأطلال <mark>والليل</mark> ساكن",
                ),
                (
                    "ماء",
                    false,
                    "شربت <mark>ماء</mark> الغدير*ووقفت على الأطلال والليل ساكن",
                ),
                (
                    "على الأطلال",
                    true,
                    "شربت ماء الغدير*ووقفت <mark>على الأطلال</mark> والليل ساكن",
                ),
            ] {
                assert_eq!(shown_snippets(&es, q, exact).await, [shown], "{q}");
            }
        })
        .await;
}

#[tokio::test]
async fn a_ranked_search_for_a_quoted_line_shows_the_verse_holding_it_with_the_line_marked_as_one()
{
    let Some(admin) = admin() else {
        return;
    };
    let docs = [poem(
        1,
        "Dyar",
        "منازل",
        "ذكرت عبلة والرماح نواهل*فهاج الشوق في قلبي\nيا دار عبلة بالجواء تكلمي*وعمي صباحا واسلمي",
    )];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(
                shown_snippets(&es, "يا دار عبلة", false).await,
                ["<mark>يا دار عبلة</mark> بالجواء تكلمي*وعمي صباحا واسلمي"]
            );
        })
        .await;
}

#[tokio::test]
async fn a_ranked_search_marks_the_word_as_written_when_only_its_stem_matches() {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [poem(
        1,
        "Lyll",
        "سهر",
        &format!("{OPENING_VERSE}\nسهرت والليل طويل*أعد النجوم"),
    )];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(
                shown_snippets(&es, "ليل", false).await,
                ["سهرت <mark>والليل</mark> طويل*أعد النجوم"]
            );
        })
        .await;
}

#[tokio::test]
async fn a_search_made_only_of_stopwords_marks_them_in_the_verse_it_shows() {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [poem(
        1,
        "Tayf",
        "طيف",
        &format!("{OPENING_VERSE}\nفقلت من أنت يا طيف*فقال أنا الهوى"),
    )];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(
                shown_snippets(&es, "من أنت", false).await,
                ["فقلت <mark>من أنت</mark> يا طيف*فقال أنا الهوى"]
            );
        })
        .await;
}

#[tokio::test]
async fn a_ranked_search_with_a_standalone_hamza_marks_the_word_as_typed_and_not_its_folded_twin() {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [poem(
        1,
        "Nahr",
        "نهر",
        &format!("{OPENING_VERSE}\nشربت ماء النهر*ما كان لي عندها"),
    )];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(
                shown_snippets(&es, "ماء", false).await,
                ["شربت <mark>ماء</mark> النهر*ما كان لي عندها"]
            );
        })
        .await;
}

#[tokio::test]
async fn a_poem_found_only_by_its_title_shows_its_opening_verse_unmarked() {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [poem(
        1,
        "Ttle",
        "حنين المسافر",
        &format!("أحن إلى بيت بعيد*وأمي تنتظر الغياب\n{OPENING_VERSE}"),
    )];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(
                shown_snippets(&es, "المسافر", false).await,
                ["أحن إلى بيت بعيد*وأمي تنتظر الغياب"]
            );
        })
        .await;
}

#[tokio::test]
async fn a_scratch_index_carries_the_extra_settings_it_was_created_with() {
    let Some(admin) = admin() else {
        return;
    };
    let endpoint = admin.endpoint();
    let docs = [poem(1, "Sttg", "سرى الطيف", OPENING_VERSE)];
    let reanalysis_cap = json!({ "index.highlight.max_analyzed_offset": 40 });
    admin
        .with_poems_and_settings(&docs, &reanalysis_cap, |_, index| async move {
            let settings: Value = endpoint
                .request(Method::GET, &format!("/{index}/_settings"))
                .send()
                .await
                .expect("the scratch index settings")
                .json()
                .await
                .expect("a settings report");
            assert_eq!(
                settings[&index]["settings"]["index"]["highlight"]["max_analyzed_offset"],
                "40"
            );
        })
        .await;
}

#[tokio::test]
async fn a_name_pasted_from_a_pdf_finds_the_poet() {
    let Some(h) = harness().await else {
        return;
    };
    let pasted = "\u{FECB}\u{FEE8}\u{FE98}\u{FEAE}\u{FE93} \u{FE91}\u{FEE6} \u{FEB7}\u{FEAA}\u{FE8D}\u{FEA9}";
    assert_first_poet(&h, pasted, "imHZ").await;
}

fn dated(id: i32, slug: &str, title: &str, content: &str, era: &str) -> Value {
    let mut doc = poem(id, slug, title, content);
    if let Some(fields) = doc.as_object_mut() {
        fields.insert("eraSlug".into(), json!(era));
    }
    doc
}

fn quoted_line() -> [Value; 3] {
    [
        dated(
            1,
            "Jahl",
            "لعمرك ما الأيام إلا معارة",
            "لعمرك ما الأيام إلا معارة*فما اسطعت من معروفها فتزود\nستبدي لك الأيام ما كنت جاهلا*ويأتيك بالأخبار من لم تزود",
            "jahili",
        ),
        dated(
            2,
            "Hdth",
            "ستبدي لك الأيام ما كنت جاهلا",
            "ستبدي لك الأيام ما كنت جاهلا*وتعرف من يبقى على العهد صادقا",
            "hadith",
        ),
        dated(
            3,
            "Mmlk",
            "تعلم فإن الدهر فيه عجائب",
            "تعلم فإن الدهر فيه عجائب*وقد قال من قبلي ستبدي لك الأيام ما كنت جاهلا\nفخذها حكمة",
            "mamluki",
        ),
    ]
}

#[tokio::test]
async fn a_line_quoted_verbatim_ranks_the_oldest_classical_poem_first_from_three_words() {
    let Some(admin) = admin() else {
        return;
    };
    admin
        .with_poems(&quoted_line(), |es, index| async move {
            for q in ["ستبدي لك الأيام ما كنت جاهلا", "ستبدي لك الأيام"]
            {
                let found = slugs(&poem_hits(&es, &index, q).await);
                assert_eq!(found, ["Jahl", "Mmlk", "Hdth"], "{q}");
            }
            for q in ["ستبدي لك", "ستبدي لك ؟", "ستبدي لك ..."] {
                let found = slugs(&poem_hits(&es, &index, q).await);
                assert_eq!(
                    found.first().map(String::as_str),
                    Some("Hdth"),
                    "{q}: {found:?}"
                );
            }
        })
        .await;
}

fn alternate(id: i32, slug: &str, primary_id: i32, doc: Value) -> Value {
    let mut doc = doc;
    if let Some(fields) = doc.as_object_mut() {
        fields.insert("id".into(), json!(id));
        fields.insert("slug".into(), json!(slug));
        fields.insert("primaryId".into(), json!(primary_id));
        fields.insert("isPrimary".into(), json!(false));
    }
    doc
}

#[tokio::test]
async fn a_line_found_only_in_an_alternate_reading_keeps_the_era_rank_of_its_poem() {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [
        dated(
            1,
            "Jahl",
            "هل غادر الشعراء من متردم",
            "هل غادر الشعراء من متردم*أم هل عرفت الدار بعد توهم",
            "jahili",
        ),
        alternate(
            2,
            "JhlB",
            1,
            dated(
                0,
                "",
                "هل غادر الشعراء من متردم",
                "هل غادر الشعراء من متردم*ولقد ذكرتك والرماح نواهل",
                "jahili",
            ),
        ),
        dated(
            3,
            "Hdth",
            "ولقد ذكرتك والرماح نواهل",
            "ولقد ذكرتك والرماح نواهل*مني وبيض الهند تقطر من دمي",
            "hadith",
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let found = slugs(&poem_hits(&es, &index, "ولقد ذكرتك والرماح نواهل").await);
            assert_eq!(found, ["JhlB", "Hdth"]);
        })
        .await;
}

fn highlighted(hits: &[Value]) -> Vec<&str> {
    hits.iter()
        .map(|hit| {
            hit.get("highlight")
                .and_then(|highlight| highlight.get("content"))
                .and_then(|content| content.get(0))
                .and_then(Value::as_str)
                .unwrap_or_default()
        })
        .collect()
}

#[tokio::test]
async fn an_exact_search_of_three_words_ranks_the_oldest_classical_poem_first_and_marks_the_line() {
    let Some(admin) = admin() else {
        return;
    };
    admin
        .with_poems(&quoted_line(), |es, index| async move {
            let hits = searched_poems(&es, &index, "ستبدي لك الأيام ما كنت جاهلا", true).await;
            assert_eq!(slugs(&hits), ["Jahl", "Mmlk", "Hdth"]);
            for marked in highlighted(&hits) {
                assert!(marked.contains("<mark>"), "{marked}");
            }
        })
        .await;
}

#[tokio::test]
async fn an_exact_search_keeps_a_standalone_hamza_apart_and_marks_the_word_as_typed() {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [
        poem(1, "Watr", "ظمأ", "شربت ماء النهر*وعدت إلى الدار"),
        poem(2, "Negn", "سؤال", "ما كان لي عندها*وعد ولا دار"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let hits = searched_poems(&es, &index, "ماء", true).await;
            assert_eq!(slugs(&hits), ["Watr"]);
            assert_eq!(
                highlighted(&hits),
                ["شربت <mark>ماء</mark> النهر*وعدت إلى الدار"]
            );
            let found = slugs(&searched_poems(&es, &index, "ما", true).await);
            assert_eq!(found, ["Negn"]);
        })
        .await;
}

#[tokio::test]
async fn punctuation_in_the_query_keeps_the_exact_title_first() {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [
        poem(1, "Qalb", "يا قلب", "يا قلب صبرا على ما كان*فالدهر يومان"),
        poem(
            2,
            "Rpts",
            "يا قلب يا قلب كم تصادر",
            "يا قلب يا قلب كم تصادر*يا قلب يا قلب لا تحزن\nيا قلب",
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            for q in ["يا قلب", "يا قلب ؟", "يا قلب؟", "، يا قلب", "(يا قلب)"]
            {
                let found = slugs(&poem_hits(&es, &index, q).await);
                assert_eq!(
                    found.first().map(String::as_str),
                    Some("Qalb"),
                    "{q}: {found:?}"
                );
            }
        })
        .await;
}

#[tokio::test]
async fn an_exact_search_finds_a_poem_by_a_title_that_is_not_in_its_text() {
    let Some(admin) = admin() else {
        return;
    };
    let docs = [
        poem(
            1,
            "Ttle",
            "حنين المسافر",
            "أحن إلى بيت بعيد*وأمي تنتظر الغياب",
        ),
        poem(2, "Othr", "سرى الطيف", "سرى الطيف ليلا*فاستهام فؤادي"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let found = slugs(&searched_poems(&es, &index, "حنين المسافر", true).await);
            assert_eq!(found, ["Ttle"]);
        })
        .await;
}

async fn browsed_eras(h: &Harness, section: &str) -> Vec<String> {
    let sent = h
        .get(&format!(
            "/v1/search?q=&types={section}&eraSlugs=jahili&exact=false"
        ))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{section}: {}", sent.body);
    sent.json()
        .get(section)
        .and_then(|found| found.get("data"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|item| {
            item.pointer("/era/slug")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string()
        })
        .collect()
}

#[tokio::test]
async fn an_era_with_no_query_lists_only_the_poems_of_that_era() {
    let Some(h) = harness().await else {
        return;
    };
    let eras = browsed_eras(&h, "poems").await;
    assert!(!eras.is_empty(), "no poems came back");
    assert!(eras.iter().all(|era| era == "jahili"), "{eras:?}");
}

#[tokio::test]
async fn an_era_with_no_query_lists_only_the_poets_of_that_era() {
    let Some(h) = harness().await else {
        return;
    };
    let eras = browsed_eras(&h, "poets").await;
    assert!(!eras.is_empty(), "no poets came back");
    assert!(eras.iter().all(|era| era == "jahili"), "{eras:?}");
}

fn shaped(mut doc: Value, changes: Value) -> Value {
    if let (Some(target), Some(extra)) = (doc.as_object_mut(), changes.as_object()) {
        target.extend(extra.clone());
    }
    doc
}

fn reading_of(primary: i32, doc: Value) -> Value {
    shaped(doc, json!({ "primaryId": primary, "isPrimary": false }))
}

fn ranked(q: &str) -> PoemSearchParams {
    PoemSearchParams {
        q: q.into(),
        ..PoemSearchParams::default()
    }
}

fn exactly(q: &str) -> PoemSearchParams {
    PoemSearchParams {
        q: q.into(),
        exact: true,
        ..PoemSearchParams::default()
    }
}

#[expect(clippy::expect_used, reason = "a failed search is a failed test")]
async fn found(es: &Es, params: PoemSearchParams) -> (Vec<String>, u32) {
    let page = es.search_poems(&params).await.expect("a search");
    (
        page.hits.into_iter().map(|hit| hit.slug).collect(),
        page.total,
    )
}

fn browsing_docs() -> Vec<Value> {
    vec![
        shaped(
            poem(1, "Jah1", "عنوان أول", "بيت أول*شطر ثان\nبيت ثالث*شطر رابع"),
            json!({ "eraSlug": "jahili" }),
        ),
        poem(2, "Mod2", "عنوان ثان", "سطر أول\nسطر ثان\nسطر ثالث"),
        shaped(
            poem(3, "Abb3", "عنوان ثالث", "قول أول*قول ثان"),
            json!({ "eraSlug": "abbasi" }),
        ),
        poem(4, "Mod4", "عنوان رابع", "كلام أول\nكلام ثان\nكلام ثالث"),
        reading_of(
            4,
            poem(5, "Alt5", "عنوان رابع", "كلام أول\nكلام ثان\nكلام ثالث"),
        ),
    ]
}

#[tokio::test]
async fn browsing_without_a_query_lists_classical_era_poems_first_then_the_newest() {
    let Some(admin) = admin() else { return };
    admin
        .with_poems(&browsing_docs(), |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("")).await;
            assert_eq!(slugs, ["Abb3", "Jah1", "Mod4", "Mod2"]);
        })
        .await;
}

#[tokio::test]
async fn browsing_lists_and_counts_primary_readings_only() {
    let Some(admin) = admin() else { return };
    admin
        .with_poems(&browsing_docs(), |es, index| async move {
            let es = searching(es, index);
            let (slugs, total) = found(&es, ranked("")).await;
            assert!(!slugs.contains(&"Alt5".to_string()), "{slugs:?}");
            assert_eq!(total, 4);
        })
        .await;
}

#[tokio::test]
async fn browsing_one_era_lists_its_poems_newest_first_with_their_opening_verse() {
    let Some(admin) = admin() else { return };
    admin
        .with_poems(&browsing_docs(), |es, index| async move {
            let es = searching(es, index);
            let page = es
                .search_poems(&PoemSearchParams {
                    era_slugs: vec!["hadith".into()],
                    ..PoemSearchParams::default()
                })
                .await
                .expect("a search");
            let shown: Vec<(&str, &str)> = page
                .hits
                .iter()
                .map(|hit| (hit.slug.as_str(), hit.snippet.as_str()))
                .collect();
            assert_eq!(shown, [("Mod4", "كلام أول"), ("Mod2", "سطر أول")]);
        })
        .await;
}

#[tokio::test]
async fn a_query_of_two_words_needs_both_and_one_of_four_words_needs_three() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(1, "Both", "قصيدة", "مر السحاب على النخيل*وسكن الليل"),
        poem(2, "Half", "قصيدة", "مر السحاب على الجبل*وسكن الليل"),
        poem(3, "Thre", "قصيدة", "السحاب فوق النخيل وفوق الجبال*بلا ضوء"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (two, _) = found(&es, ranked("السحاب النخيل")).await;
            assert!(!two.contains(&"Half".to_string()), "{two:?}");
            assert!(two.contains(&"Both".to_string()), "{two:?}");
            let (four, _) = found(&es, ranked("السحاب النخيل الجبال القمر")).await;
            assert!(four.contains(&"Thre".to_string()), "{four:?}");
            assert!(!four.contains(&"Both".to_string()), "{four:?}");
        })
        .await;
}

#[tokio::test]
async fn a_classical_era_poem_outranks_the_same_words_in_a_modern_one() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(1, "Mdrn", "الليل", "طال الليل*على الساهر"),
        shaped(
            poem(2, "Clsc", "الليل", "طال الليل*على الساهر"),
            json!({ "eraSlug": "jahili" }),
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(found(&es, ranked("الليل")).await.0, ["Clsc", "Mdrn"]);
        })
        .await;
}

#[tokio::test]
async fn poems_that_score_the_same_are_listed_oldest_first() {
    let Some(admin) = admin() else { return };
    let docs = [7, 3, 5].map(|id| poem(id, &format!("Tie{id}"), "الليل", "طال الليل*على الساهر"));
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(
                found(&es, ranked("الليل")).await.0,
                ["Tie3", "Tie5", "Tie7"]
            );
            assert_eq!(
                found(&es, exactly("طال الليل")).await.0,
                ["Tie3", "Tie5", "Tie7"]
            );
        })
        .await;
}

#[tokio::test]
async fn an_alternate_reading_ranks_below_a_primary_poem_with_the_same_words() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(5, "Prim", "قصيدة", "طال الليل*على الساهر"),
        poem(2, "Othr", "قصيدة", "شطر آخر*لا علاقة له"),
        reading_of(2, poem(3, "Read", "قصيدة", "طال الليل*على الساهر")),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(found(&es, ranked("طال الليل")).await.0, ["Prim", "Read"]);
            assert_eq!(found(&es, exactly("طال الليل")).await.0, ["Prim", "Read"]);
        })
        .await;
}

#[tokio::test]
async fn a_poem_found_in_both_of_its_readings_is_shown_and_counted_once() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(1, "Once", "قصيدة", "طال الليل*على الساهر"),
        reading_of(1, poem(2, "Twce", "قصيدة", "طال الليل*على الساهر")),
        poem(3, "Thrd", "قصيدة", "طال الليل*يا صاحبي"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for params in [ranked("طال الليل"), exactly("طال الليل")] {
                let (mut slugs, total) = found(&es, params).await;
                slugs.sort();
                assert_eq!(slugs, ["Once", "Thrd"]);
                assert_eq!(total, 2);
            }
        })
        .await;
}

#[tokio::test]
async fn an_exact_search_finds_the_words_together_in_the_typed_order_in_a_title_or_a_verse() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(1, "Vrse", "قصيدة", "طال الليل علينا*وانقضى"),
        poem(2, "Ttle", "طال الليل", "شطر أول*شطر ثان"),
        poem(3, "Aprt", "قصيدة", "طال بنا الليل*وانقضى"),
        poem(4, "Rvrs", "قصيدة", "الليل طال*وانقضى"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (mut slugs, _) = found(&es, exactly("طال الليل")).await;
            slugs.sort();
            assert_eq!(slugs, ["Ttle", "Vrse"]);
        })
        .await;
}

#[tokio::test]
async fn a_word_typed_with_a_standalone_hamza_ranks_the_poems_that_spell_it_so_first() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(1, "Fold", "قصيدة", "شربت ما النهر*وانتهى السمر"),
        poem(2, "Hmza", "قصيدة", "شربت ماء النهر*وانتهى السمر"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("ماء")).await;
            assert_eq!(slugs.first().map(String::as_str), Some("Hmza"), "{slugs:?}");
            let (slugs, _) = found(
                &es,
                PoemSearchParams {
                    era_slugs: vec!["hadith".into()],
                    ..ranked("ماء")
                },
            )
            .await;
            assert_eq!(slugs.first().map(String::as_str), Some("Hmza"), "{slugs:?}");
        })
        .await;
}

#[tokio::test]
async fn a_word_typed_with_a_hamza_on_its_alef_ranks_its_spelling_above_titles_that_only_fold_to_it()
 {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Ilam",
            "إلام ألام فيك",
            "إلام ألام فيك وكم أعادى*أما لي في هواك من رشاد",
        ),
        poem(2, "Umms", "قصيدة", "لك الأم حب لا يزول*وفي قلبي لها وطن"),
        poem(3, "Sala", "سال الدمع", "سال الدمع على الخد*ولم يبق لي صبر"),
        poem(4, "Saal", "قصيدة", "سأل الفتى عن داره*فأجابه الطلل"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for (q, slug) in [("الأم", "Umms"), ("سأل", "Saal")] {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(
                    slugs.first().map(String::as_str),
                    Some(slug),
                    "{q}: {slugs:?}"
                );
            }
            let (mut slugs, _) = found(&es, ranked("الام")).await;
            slugs.sort();
            assert_eq!(slugs, ["Ilam", "Umms"]);
        })
        .await;
}

#[tokio::test]
async fn among_equal_matches_the_poem_more_people_viewed_ranks_first_but_never_above_a_better_match()
 {
    let Some(admin) = admin() else { return };
    let verse = "طال الشوق في قلبي*ولم يبق لي صبر";
    let docs = [
        poem(1, "None", "قصيدة", verse),
        shaped(poem(2, "Some", "قصيدة", verse), json!({ "viewers": 5 })),
        shaped(poem(3, "Many", "قصيدة", verse), json!({ "viewers": 900 })),
        poem(4, "Ttle", "الشوق", "طال الليل في قلبي*ولم يبق لي صبر"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("الشوق")).await;
            assert_eq!(slugs, ["Ttle", "Many", "Some", "None"]);
        })
        .await;
}

#[tokio::test]
async fn a_classical_poem_that_opens_with_a_short_search_ranks_with_poems_titled_by_it() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(1, "Modr", "يا رب", "يا رب يا رب*اغفر لنا"),
        shaped(
            poem(
                2,
                "Clas",
                "يا رب إن عظمت ذنوبي كثرة",
                "يا رب إن عظمت ذنوبي كثرة*فلقد علمت بأن عفوك أعظم",
            ),
            json!({ "eraSlug": "abbasi", "viewers": 115 }),
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("يا رب")).await;
            assert_eq!(slugs.first().map(String::as_str), Some("Clas"), "{slugs:?}");
        })
        .await;
}

#[tokio::test]
async fn a_line_quoted_with_a_letter_missing_finds_its_poem_above_poems_that_share_its_other_words()
{
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Line",
            "واحر قلباه",
            "الخيل والليل والبيداء تعرفني*والسيف والرمح والقرطاس والقلم",
        ),
        poem(
            2,
            "Seed",
            "تعرفني",
            "تعرفني الخيل في الصباح والليل*وتعرفني الأرض والسماء",
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("الخيل والليل والبداء تعرفني")).await;
            assert_eq!(slugs.first().map(String::as_str), Some("Line"), "{slugs:?}");
        })
        .await;
}

#[tokio::test]
async fn a_search_for_a_poets_whole_name_lists_that_poets_poems_above_poems_about_the_poet() {
    let Some(admin) = admin() else { return };
    let docs = [
        shaped(
            poem(
                1,
                "Khay",
                "واحر قلباه",
                "الخيل والليل والبيداء تعرفني*والسيف والرمح والقرطاس والقلم",
            ),
            json!({ "poetName": "المتنبي", "poetPoemsCount": 317 }),
        ),
        poem(2, "Abot", "إلى المتنبي", "سلام على المتنبي*شاعر العرب الأكبر"),
        shaped(
            poem(
                3,
                "Antr",
                "هل غادر",
                "هل غادر الشعراء من متردم*أم هل عرفت الدار",
            ),
            json!({ "poetName": "عنترة بن شداد" }),
        ),
        poem(
            4,
            "Abtr",
            "عنترة بن شداد",
            "عنترة بن شداد فارس عبس*ذكرته فطال الليل",
        ),
        shaped(
            poem(
                5,
                "Shpt",
                "يا ساكن القلب",
                "يا ساكن القلب ما للقلب من سكن*إلا هواك",
            ),
            json!({ "poetName": "شمس", "poetPoemsCount": 24 }),
        ),
        poem(6, "Shti", "شمس", "شمس الضحى طلعت*فأشرق الوادي"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for (q, slug) in [
                ("المتنبي", "Khay"),
                ("عنترة بن شداد", "Antr"),
                ("شمس", "Shti"),
            ] {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(
                    slugs.first().map(String::as_str),
                    Some(slug),
                    "{q}: {slugs:?}"
                );
            }
        })
        .await;
}

#[tokio::test]
async fn asking_for_a_poet_by_an_inflected_form_of_the_name_lists_that_poets_poems() {
    let Some(admin) = admin() else { return };
    let docs = [
        shaped(
            poem(
                1,
                "Imru",
                "قفا نبك",
                "قفا نبك من ذكرى حبيب ومنزل*بسقط اللوى",
            ),
            json!({ "poetName": "امرؤ القيس" }),
        ),
        poem(
            2,
            "Ment",
            "إلى امرئ القيس",
            "سلام على امرئ القيس*ملك الشعراء",
        ),
        shaped(
            poem(
                3,
                "Nuwa",
                "دع عنك لومي",
                "دع عنك لومي فإن اللوم إغراء*وداوني بالتي كانت هي الداء",
            ),
            json!({ "poetName": "أبو نواس" }),
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for (q, slug) in [("قصائد امرئ القيس", "Imru"), ("قصائد أبي نواس", "Nuwa")]
            {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(
                    slugs.first().map(String::as_str),
                    Some(slug),
                    "{q}: {slugs:?}"
                );
            }
        })
        .await;
}

#[tokio::test]
async fn a_search_naming_a_collection_ranks_its_poems_above_poems_that_only_say_its_name() {
    let Some(admin) = admin() else { return };
    let muallaqa = |doc: Value, poet: &str| {
        shaped(
            doc,
            json!({ "collectionName": "المعلقات", "collectionSlug": "almuallaqat", "poetName": poet }),
        )
    };
    let docs = [
        muallaqa(
            poem(
                1,
                "Qifa",
                "قفا نبك",
                "قفا نبك من ذكرى حبيب ومنزل*بسقط اللوى",
            ),
            "امرؤ القيس",
        ),
        muallaqa(
            poem(
                2,
                "Hal",
                "هل غادر",
                "هل غادر الشعراء من متردم*أم هل عرفت الدار",
            ),
            "عنترة بن شداد",
        ),
        poem(
            3,
            "Titl",
            "المعلقات السبع",
            "قرأت المعلقات السبع*فطاب لي السهر",
        ),
        poem(
            4,
            "Ruhi",
            "روحي معلقة",
            "روحي معلقة به كالنار*ولا أرى في الليل غير الدار",
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for q in ["المعلقات", "المعلقات السبع"] {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(
                    slugs.get(..2).map(<[String]>::len),
                    Some(2),
                    "{q}: {slugs:?}"
                );
                assert!(
                    slugs[..2]
                        .iter()
                        .all(|slug| slug == "Qifa" || slug == "Hal"),
                    "{q}: {slugs:?}"
                );
            }
            let (slugs, _) = found(&es, ranked("معلقة عنترة")).await;
            assert_eq!(slugs.first().map(String::as_str), Some("Hal"), "{slugs:?}");
            let (slugs, _) = found(&es, ranked("روحي معلقة")).await;
            assert_eq!(slugs.first().map(String::as_str), Some("Ruhi"), "{slugs:?}");
        })
        .await;
}

#[tokio::test]
async fn a_line_quoted_without_the_wa_or_fa_before_its_first_word_still_finds_its_poem() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Sahm",
            "قصيدة",
            "فسهمان في قلبي وقلبي واحد*وَلَو كانَ سَهماً واحِداً لَكَفَيتُهُ",
        ),
        poem(
            2,
            "Lawk",
            "لو كان",
            "لو كان لي قلب*لكان سهما في الهوى واحدا",
        ),
        poem(3, "Fala", "قصيدة", "فلا تحسبن الحب سهلا*فإن الحب صعب"),
        poem(4, "Lata", "لا تحسبن", "لا تحسبن الدهر يبقى*على حال من الأحوال"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for (q, slug) in [("لو كان سهما واحدا", "Sahm"), ("لا تحسبن الحب سهلا", "Fala")]
            {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(
                    slugs.first().map(String::as_str),
                    Some(slug),
                    "{q}: {slugs:?}"
                );
            }
        })
        .await;
}

#[tokio::test]
async fn a_line_with_two_words_wrong_finds_its_poem_by_the_word_pairs_it_keeps() {
    let Some(admin) = admin() else { return };
    let mut docs = vec![
        poem(
            1,
            "Line",
            "قصيدة",
            "أتظعن يا قلب مع من ظعن*حبيبين أندب نفسي إذن",
        ),
        poem(
            2,
            "Scat",
            "يا قلب",
            "يا قلب صبرا على من ضعن*وسر مع الركب يا قلب",
        ),
    ];
    docs.extend(filler());
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("أتضعن يا قلب مع من ضعن")).await;
            assert_eq!(slugs.first().map(String::as_str), Some("Line"), "{slugs:?}");
        })
        .await;
}

#[tokio::test]
async fn a_particle_typed_joined_to_its_word_finds_the_title_and_the_line_written_apart() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Rabb",
            "يا رب إن عظمت ذنوبي كثرة",
            "يا رب إن عظمت ذنوبي كثرة*فلقد علمت بأن عفوك أعظم",
        ),
        poem(
            2,
            "Majd",
            "دببت للمجد والساعون قد بلغوا",
            "دببت للمجد والساعون قد بلغوا\nلا تحسب المجد تمرا أنت آكله*لن تبلغ المجد حتى تلعق الصبرا",
        ),
        poem(
            3,
            "Tamr",
            "المجد تمرا",
            "يحسب المجد تمرا من يجهله*والمجد صبر على طول المدى",
        ),
        poem(4, "Yasm", "ياسمين الشام", "ياسمين الشام فواح*على الدروب"),
        shaped(
            poem(5, "Smin", "يا سمين القوم", "يا سمين القوم مهلا*قد شبعنا"),
            json!({ "viewers": 10 }),
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for (q, slug) in [
                ("يارب", "Rabb"),
                ("لاتحسب المجد تمرا", "Majd"),
            ] {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(
                    slugs.first().map(String::as_str),
                    Some(slug),
                    "{q}: {slugs:?}"
                );
            }
            assert_eq!(found(&es, ranked("ياسمين")).await.0, ["Yasm", "Smin"]);
            assert_eq!(
                shown_snippets(&es, "لاتحسب المجد تمرا", false)
                    .await
                    .first()
                    .map(String::as_str),
                Some("<mark>لا تحسب المجد تمرا</mark> أنت آكله*لن تبلغ <mark>المجد</mark> حتى تلعق الصبرا")
            );
        })
        .await;
}

#[tokio::test]
async fn a_particle_typed_apart_finds_the_title_and_the_line_written_joined() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Zaal",
            "مازال يحلف لي بكل يمين",
            "مازال يحلف لي بكل يمين*ألا يخون مودتي ويميني",
        ),
        poem(
            2,
            "Half",
            "يحلف لي",
            "صاحب يحلف لي بكل يمين*ثم ينسى ما زال من عهده",
        ),
        poem(3, "Yrbb", "دعاء", "دعوتك يارب العباد*فكن لي"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for (q, slug) in [("ما زال يحلف لي", "Zaal"), ("يا رب", "Yrbb")] {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(
                    slugs.first().map(String::as_str),
                    Some(slug),
                    "{q}: {slugs:?}"
                );
            }
            assert_eq!(
                shown_snippets(&es, "ما زال يحلف لي", false)
                    .await
                    .first()
                    .map(String::as_str),
                Some("<mark>مازال يحلف لي</mark> بكل يمين*ألا يخون مودتي ويميني")
            );
        })
        .await;
}

#[tokio::test]
async fn a_short_search_ranks_a_title_that_opens_with_its_words_above_one_that_opens_with_a_longer_word()
 {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Layl",
            "يا ليل الصب متى غده",
            "يا ليل الصب متى غده*أقيام الساعة موعده",
        ),
        shaped(
            poem(
                2,
                "Lyla",
                "يا ليلى ما للهوى",
                "يا ليلى ما للهوى*يا ليل طال السهر",
            ),
            json!({ "viewers": 400 }),
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("يا ليل")).await;
            assert_eq!(slugs, ["Layl", "Lyla"]);
        })
        .await;
}

#[tokio::test]
async fn a_poets_name_typed_without_its_spaces_lists_that_poets_poems_first() {
    let Some(admin) = admin() else { return };
    let docs = [
        shaped(
            poem(
                1,
                "Nwas",
                "دع عنك لومي",
                "دع عنك لومي فإن اللوم إغراء*وداوني بالتي كانت هي الداء",
            ),
            json!({ "poetName": "أبو نواس", "poetPoemsCount": 1198 }),
        ),
        poem(
            2,
            "Awrq",
            "من أوراق أبونواس",
            "من أوراق أبونواس*ملك أم كتابة",
        ),
        shaped(
            poem(
                3,
                "Bari",
                "مرثية النار الأولى",
                "ما لم تقله زرقاء اليمامة*شيء يطل الآن من هذي الذرى",
            ),
            json!({ "poetName": "محمد عبد الباري" }),
        ),
        poem(
            4,
            "Abot",
            "إلى محمد عبدالباري",
            "محمد عبدالباري يا شاعرا*سلام عليك",
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for (q, slug) in [("ابونواس", "Nwas"), ("محمد عبدالباري", "Bari")] {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(
                    slugs.first().map(String::as_str),
                    Some(slug),
                    "{q}: {slugs:?}"
                );
            }
        })
        .await;
}

#[tokio::test]
async fn one_word_after_a_request_word_ranks_a_title_that_opens_with_it_above_a_poet_named_with_it()
{
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Feas",
            "العيد أقبل",
            "العيد أقبل باسما*فاستبشرت كل القلوب",
        ),
        shaped(
            poem(
                2,
                "Poet",
                "وطني المفدى",
                "وطني المفدى بالكفاح تحررا*وسما على هام الزمان",
            ),
            json!({ "poetName": "محمد العيد آل خليفة" }),
        ),
        poem(3, "Text", "صباح", "جاء الصباح وفيه العيد*فقم نغني"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("قصيدة العيد")).await;
            assert_eq!(slugs, ["Feas", "Poet", "Text"]);
        })
        .await;
}

#[tokio::test]
async fn one_word_after_a_request_word_lists_a_prolific_poet_named_with_it_above_a_title_that_opens_with_it()
 {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Titl",
            "شوقي إليك",
            "شوقي إليك يزيد كل مساء*والبعد يطفئ ما بقي",
        ),
        shaped(
            poem(
                2,
                "Shwq",
                "نهج البردة",
                "ريم على القاع بين البان والعلم*أحل سفك دمي في الأشهر الحرم",
            ),
            json!({ "poetName": "أحمد شوقي", "poetPoemsCount": 804 }),
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("شعر شوقي")).await;
            assert_eq!(slugs, ["Shwq", "Titl"]);
        })
        .await;
}

#[tokio::test]
async fn asking_for_a_poem_about_a_subject_searches_the_subject_alone() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(
            1,
            "Umma",
            "الأم مدرسة",
            "الأم مدرسة إذا أعددتها*أعددت شعبا طيب الأعراق",
        ),
        poem(2, "Asks", "سؤال", "سألت عن الأم في الدار*فقالوا مضت منذ عام"),
        shaped(
            poem(3, "Nams", "غريب", "غريب على الخليج*يصيح بالخليج"),
            json!({ "poetName": "الأم الحزينة", "viewers": 90 }),
        ),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            let (slugs, _) = found(&es, ranked("قصيدة عن الأم")).await;
            assert_eq!(slugs, ["Umma", "Asks", "Nams"]);
        })
        .await;
}

#[tokio::test]
async fn a_word_typed_on_an_urdu_or_kurdish_keyboard_finds_its_arabic_spelling() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(1, "Layl", "هذه ليلى", "هذه ليلى وهذا حيها*فانزلا"),
        poem(2, "Othr", "سلام", "سلام على الدار*وأهل الدار"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for q in ["ھذه ليلے", "ہذە ليلى"] {
                let (slugs, _) = found(&es, ranked(q)).await;
                assert_eq!(slugs, ["Layl"], "{q}");
            }
        })
        .await;
}

#[tokio::test]
async fn every_facet_narrows_a_search_to_poems_carrying_its_value() {
    let Some(admin) = admin() else { return };
    let variants: [(&str, &str); 7] = [
        ("poetSlug", "Oth1"),
        ("eraSlug", "abbasi"),
        ("meterSlug", "alkamil"),
        ("themeSlug", "alghazal"),
        ("rhymeSlug", "lam"),
        ("poemTypeSlug", "hurr"),
        ("collectionSlug", "almuallaqat"),
    ];
    let mut docs = vec![poem(1, "Base", "قصيدة", "كلمة واحدة*شطر ثان")];
    for (offset, (field, value)) in (2..).zip(variants) {
        docs.push(shaped(
            poem(
                offset,
                &format!("Fac{offset}"),
                "قصيدة",
                "كلمة واحدة*شطر ثان",
            ),
            json!({ field: value }),
        ));
    }
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            for (offset, (field, value)) in (2..).zip(variants) {
                let values = vec![value.to_string()];
                let mut params = ranked("كلمة");
                match field {
                    "poetSlug" => params.poet_slugs = values,
                    "eraSlug" => params.era_slugs = values,
                    "meterSlug" => params.meter_slugs = values,
                    "themeSlug" => params.theme_slugs = values,
                    "rhymeSlug" => params.rhyme_slugs = values,
                    "poemTypeSlug" => params.poem_type_slugs = values,
                    _ => params.collection_slugs = values,
                }
                assert_eq!(
                    found(&es, params).await.0,
                    [format!("Fac{offset}")],
                    "{field}"
                );
            }
        })
        .await;
}

#[tokio::test]
async fn a_word_in_a_title_outranks_the_same_word_in_a_verse() {
    let Some(admin) = admin() else { return };
    let docs = [
        poem(1, "Vrse", "قصيدة", "طال الليل*على الساهر"),
        poem(2, "Ttle", "الليل", "شطر أول*شطر ثان"),
    ];
    admin
        .with_poems(&docs, |es, index| async move {
            let es = searching(es, index);
            assert_eq!(found(&es, ranked("الليل")).await.0, ["Ttle", "Vrse"]);
        })
        .await;
}

fn poet(id: i32, slug: &str, name: &str, name_sort: &str, nickname: &str, poems: i32) -> Value {
    json!({
        "id": id, "slug": slug, "name": name, "nickname": nickname, "nameDisplay": name,
        "nameSort": name_sort, "poemsCount": poems, "eraSlug": "abbasi", "eraName": "عباسي",
    })
}

fn searching_poets(es: Es, index: String) -> Es {
    let mut es = es;
    es.poets_alias = index;
    es
}

fn poets() -> Vec<Value> {
    vec![
        poet(1, "Bakr", "بكر", "بكر", "", 5),
        poet(2, "Ahm2", "أحمد", "احمد", "", 5),
        poet(3, "Zayd", "زيد", "زيد", "", 9),
        poet(4, "Ahm4", "أحمد", "احمد", "", 5),
        poet(5, "Ahm5", "أحمد", "احمد", "", 8),
        poet(6, "Mtnb", "المتنبي", "المتنبي", "أبو الطيب", 300),
    ]
}

#[tokio::test]
async fn the_poets_list_puts_more_poems_first_then_orders_by_name_then_by_id() {
    let Some(admin) = admin() else { return };
    admin
        .with_poets(&poets(), |es, index| async move {
            let es = searching_poets(es, index);
            let (page, total) = es
                .list_poets(&PoetListParams::default())
                .await
                .expect("a list");
            let slugs: Vec<&str> = page.items.iter().map(|poet| poet.slug.as_str()).collect();
            assert_eq!(slugs, ["Mtnb", "Zayd", "Ahm5", "Ahm2", "Ahm4", "Bakr"]);
            assert_eq!(total, 6);
            assert!(page.next.is_none() && page.prev.is_none());
        })
        .await;
}

#[expect(clippy::expect_used, reason = "a failed list is a failed test")]
async fn poet_pages(
    es: &Es,
    q: &str,
    raw: Option<String>,
) -> (Vec<String>, Option<String>, Option<String>) {
    let (page, _) = es
        .list_poets(&PoetListParams {
            q: q.into(),
            cursor: raw.map(|raw| cursor::decode::<PoetPosition>(&raw).expect("a cursor")),
            page_size: 2,
            ..PoetListParams::default()
        })
        .await
        .expect("a list");
    (
        page.items.into_iter().map(|poet| poet.slug).collect(),
        page.next.map(cursor::encode),
        page.prev.map(cursor::encode),
    )
}

#[tokio::test]
async fn following_the_poets_list_cursors_forward_and_back_visits_the_same_pages() {
    let Some(admin) = admin() else { return };
    admin
        .with_poets(&poets(), |es, index| async move {
            let es = searching_poets(es, index);
            for (q, expected) in [
                (
                    "",
                    vec![
                        vec!["Mtnb", "Zayd"],
                        vec!["Ahm5", "Ahm2"],
                        vec!["Ahm4", "Bakr"],
                    ],
                ),
                ("أحمد", vec![vec!["Ahm5", "Ahm2"], vec!["Ahm4"]]),
            ] {
                let (slugs, mut next, mut prev) = poet_pages(&es, q, None).await;
                let mut forward = vec![slugs];
                while let Some(raw) = next {
                    let (slugs, following, before) = poet_pages(&es, q, Some(raw)).await;
                    forward.push(slugs);
                    next = following;
                    prev = before;
                }
                assert_eq!(forward, expected, "{q}");
                let mut back = vec![forward.last().cloned().unwrap_or_default()];
                while let Some(raw) = prev {
                    let (slugs, _, before) = poet_pages(&es, q, Some(raw)).await;
                    back.push(slugs);
                    prev = before;
                }
                back.reverse();
                assert_eq!(back, forward, "{q}");
            }
        })
        .await;
}

#[tokio::test]
async fn poets_matching_an_exact_name_equally_are_ordered_like_the_poets_list() {
    let Some(admin) = admin() else { return };
    admin
        .with_poets(&poets(), |es, index| async move {
            let es = searching_poets(es, index);
            let page = es
                .search_poets(&PoetSearchParams {
                    q: "أحمد".into(),
                    exact: true,
                    ..PoetSearchParams::default()
                })
                .await
                .expect("a search");
            let slugs: Vec<&str> = page.hits.iter().map(|poet| poet.slug.as_str()).collect();
            assert_eq!(slugs, ["Ahm5", "Ahm2", "Ahm4"]);
        })
        .await;
}

async fn first_poets(es: &Es, q: &str) -> Vec<String> {
    es.search_poets(&PoetSearchParams {
        q: q.into(),
        ..PoetSearchParams::default()
    })
    .await
    .expect("a search")
    .hits
    .into_iter()
    .map(|poet| poet.slug)
    .collect()
}

#[tokio::test]
async fn a_poet_with_far_more_poems_outranks_a_slightly_closer_match_on_the_same_word() {
    let Some(admin) = admin() else { return };
    let docs = [
        poet(1, "Zhyr", "زهير بن أبي سلمى", "زهير بن ابي سلمى", "", 104),
        poet(2, "Hlby", "زهير الحلبي", "زهير الحلبي", "", 2),
    ];
    admin
        .with_poets(&docs, |es, index| async move {
            let es = searching_poets(es, index);
            assert_eq!(first_poets(&es, "زهير").await, ["Zhyr", "Hlby"]);
        })
        .await;
}

#[tokio::test]
async fn a_minor_poet_searched_by_his_whole_name_still_ranks_above_a_more_popular_poet_sharing_it()
{
    let Some(admin) = admin() else { return };
    let mut docs = vec![
        poet(1, "Hdhl", "أبو ذؤيب الهذلي", "ابو ذؤيب الهذلي", "", 30),
        poet(2, "Mnor", "أبو ذؤيب", "ابو ذؤيب", "", 1),
    ];
    for i in 0..100 {
        let name = format!("شاعر{i} بن فلان");
        docs.push(poet(10 + i, &format!("F{i:03}"), &name, &name, "", 5));
    }
    admin
        .with_poets(&docs, |es, index| async move {
            let es = searching_poets(es, index);
            assert_eq!(
                first_poets(&es, "أبو ذؤيب")
                    .await
                    .first()
                    .map(String::as_str),
                Some("Mnor")
            );
        })
        .await;
}

#[tokio::test]
async fn a_poet_is_found_by_nickname_and_every_word_must_reach_the_same_poet() {
    let Some(admin) = admin() else { return };
    admin
        .with_poets(&poets(), |es, index| async move {
            let es = searching_poets(es, index);
            let by_nickname = es
                .search_poets(&PoetSearchParams {
                    q: "أبو الطيب".into(),
                    ..PoetSearchParams::default()
                })
                .await
                .expect("a search");
            assert_eq!(
                by_nickname.hits.first().map(|poet| poet.slug.as_str()),
                Some("Mtnb")
            );
            let split = es
                .search_poets(&PoetSearchParams {
                    q: "زيد بكر".into(),
                    ..PoetSearchParams::default()
                })
                .await
                .expect("a search");
            assert!(
                split.hits.is_empty(),
                "{:?}",
                split.hits.iter().map(|poet| &poet.slug).collect::<Vec<_>>()
            );
        })
        .await;
}
