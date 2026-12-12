use std::time::Duration;

use axum::http::StatusCode;
use diesel::sql_types::Text;
use diesel_async::RunQueryDsl;
use serde_json::Value;

use crate::{Harness, harness};

const LOCALE: &str = "zz";

const TABLES: [&str; 12] = [
    "poem_translation_verses",
    "poem_translations",
    "poet_translations",
    "era_translations",
    "meter_translations",
    "rhyme_translations",
    "theme_translations",
    "collection_translations",
    "poem_type_translations",
    "feeling_translations",
    "word_ending_translations",
    "word_glosses",
];

struct Owner {
    pool: qafiyah_api::db::PgPool,
}

impl Owner {
    fn connect() -> Option<Self> {
        let Ok(url) = std::env::var("QAFIYAH_TEST_DATABASE_ADMIN_URL") else {
            eprintln!("skipping: QAFIYAH_TEST_DATABASE_ADMIN_URL is not set");
            return None;
        };
        let pool = qafiyah_api::db::pool(
            &url,
            1,
            Duration::from_secs(10),
            String::new(),
            Duration::ZERO,
        )
        .expect("the corpus database as its owner");
        Some(Self { pool })
    }

    async fn run(&self, sql: &str, binds: &[&str]) {
        let mut conn = self.pool.get().await.expect("an owner connection");
        let mut query = diesel::sql_query(sql).into_boxed();
        for bind in binds {
            query = query.bind::<Text, _>((*bind).to_string());
        }
        query.execute(&mut conn).await.expect(sql);
    }

    async fn clear(&self) {
        for table in TABLES {
            self.run(
                &format!("DELETE FROM public.{table} WHERE locale = $1"),
                &[LOCALE],
            )
            .await;
        }
    }
}

fn locales(body: &Value) -> Vec<String> {
    body.get("data")
        .and_then(|data| data.get("locales"))
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

fn slugs(body: &Value) -> Vec<String> {
    body.get("data")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.get("slug").and_then(Value::as_str).map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

struct Fixture {
    poem: String,
    poet: String,
    meter: String,
    other_meter: String,
    feeling: String,
    ending: String,
}

async fn fixture(h: &Harness) -> Fixture {
    let poem = h
        .text(
            "SELECT p.slug AS value FROM public.feeling_branch_verses f \
             JOIN public.poems p ON p.id = f.poem_id \
             WHERE NOT p.is_hidden AND p.recension_of_id IS NULL \
             ORDER BY f.feeling_id, f.rank LIMIT 1",
            &[],
        )
        .await
        .expect("a shown poem with a feeling");
    let poet = h
        .text(
            "SELECT t.slug AS value FROM public.poems p JOIN public.poets t ON t.id = p.poet_id WHERE p.slug = $1",
            &[&poem],
        )
        .await
        .expect("the poem's poet");
    let meter = h
        .text(
            "SELECT m.slug AS value FROM public.poems p JOIN public.meters m ON m.id = p.meter_id WHERE p.slug = $1",
            &[&poem],
        )
        .await
        .expect("the poem's meter");
    let other_meter = h
        .text(
            "SELECT slug AS value FROM public.meters WHERE slug <> $1 ORDER BY id LIMIT 1",
            &[&meter],
        )
        .await
        .expect("another meter");
    let feeling = h
        .text(
            "SELECT e.slug AS value FROM public.feeling_branch_verses f \
             JOIN public.poems p ON p.id = f.poem_id \
             JOIN public.feelings e ON e.id = f.feeling_id \
             WHERE p.slug = $1 ORDER BY f.feeling_id, f.rank LIMIT 1",
            &[&poem],
        )
        .await
        .expect("a feeling of the poem");
    let ending = h
        .text(
            "SELECT slug AS value FROM public.word_endings WHERE parent IS NULL ORDER BY words_count DESC LIMIT 1",
            &[],
        )
        .await
        .expect("a one-letter ending");
    Fixture {
        poem,
        poet,
        meter,
        other_meter,
        feeling,
        ending,
    }
}

async fn load_poem(owner: &Owner, f: &Fixture) {
    owner
        .run(
            "INSERT INTO public.poem_translations (poem_id, locale, title) \
             SELECT id, $2, 'A test title' FROM public.poems WHERE slug = $1",
            &[&f.poem, LOCALE],
        )
        .await;
    owner
        .run(
            "INSERT INTO public.poem_translation_verses (poem_id, locale, position, content) \
             SELECT v.poem_id, $2, v.position, 'first part ' || v.position || '*second part' \
             FROM public.poem_verses v JOIN public.poems p ON p.id = v.poem_id WHERE p.slug = $1",
            &[&f.poem, LOCALE],
        )
        .await;
}

#[expect(clippy::indexing_slicing, reason = "a missing field is a failed test")]
async fn check(h: &Harness, owner: &Owner, f: &Fixture) {
    let poem_path = format!("/v1/translations/{LOCALE}/poems/{}", f.poem);
    let arabic_path = format!("/v1/poems/{}", f.poem);
    let arabic_before = h.get(&arabic_path).await.body;

    assert_eq!(h.get(&poem_path).await.status, StatusCode::NOT_FOUND);
    let alternates = h
        .get(&format!("/v1/translations/alternates/poems/{}", f.poem))
        .await
        .json();
    assert!(!locales(&alternates).contains(&LOCALE.to_string()));

    load_poem(owner, f).await;
    assert_eq!(
        h.get(&poem_path).await.status,
        StatusCode::NOT_FOUND,
        "a poem whose poet has no translation has no page"
    );

    owner
        .run(
            "INSERT INTO public.poet_translations (poet_id, locale, name) \
             SELECT id, $2, 'A test poet' FROM public.poets WHERE slug = $1",
            &[&f.poet, LOCALE],
        )
        .await;
    let sent = h.get(&poem_path).await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let poem = sent.json();
    assert_eq!(poem["data"]["title"], "A test title");
    assert_eq!(poem["data"]["poet"]["name"], "A test poet");
    assert_eq!(poem["data"]["verses"][0][1], "second part");
    assert!(
        poem["data"].get("meter").is_none(),
        "an untranslated meter is left out"
    );
    assert_eq!(locales(&poem), [LOCALE]);

    owner
        .run(
            "INSERT INTO public.meter_translations (meter_id, locale, name) \
             SELECT id, $2, 'A test meter' FROM public.meters WHERE slug = $1",
            &[&f.meter, LOCALE],
        )
        .await;
    owner
        .run(
            "INSERT INTO public.meter_translations (meter_id, locale, name) \
             SELECT id, $2, 'An empty meter' FROM public.meters WHERE slug = $1",
            &[&f.other_meter, LOCALE],
        )
        .await;
    let poem = h.get(&poem_path).await.json();
    assert_eq!(poem["data"]["meter"]["name"], "A test meter");
    let meters = h
        .get(&format!("/v1/translations/{LOCALE}/terms/meters"))
        .await
        .json();
    assert!(slugs(&meters).contains(&f.meter));
    assert!(
        !slugs(&meters).contains(&f.other_meter),
        "a term without a translated poem has no page"
    );
    assert_eq!(
        h.get(&format!(
            "/v1/translations/{LOCALE}/terms/meters/{}",
            f.other_meter
        ))
        .await
        .status,
        StatusCode::NOT_FOUND
    );

    let alternates = h
        .get(&format!("/v1/translations/alternates/poems/{}", f.poem))
        .await
        .json();
    assert!(locales(&alternates).contains(&LOCALE.to_string()));
    let meter_alternates = h
        .get(&format!("/v1/translations/alternates/meters/{}", f.meter))
        .await
        .json();
    assert!(locales(&meter_alternates).contains(&LOCALE.to_string()));

    let list = h
        .get(&format!("/v1/translations/{LOCALE}/poems"))
        .await
        .json();
    assert!(slugs(&list).contains(&f.poem));
    assert_eq!(list["total"], 1);
    let filtered = h
        .get(&format!(
            "/v1/translations/{LOCALE}/poems?meter={}",
            f.other_meter
        ))
        .await
        .json();
    assert_eq!(filtered["total"], 0);
    let poem_slugs = h
        .get(&format!("/v1/translations/{LOCALE}/poems/slugs"))
        .await
        .json();
    assert_eq!(poem_slugs["data"][0]["slug"], f.poem.as_str());

    let poet = h
        .get(&format!("/v1/translations/{LOCALE}/poets/{}", f.poet))
        .await
        .json();
    assert_eq!(poet["data"]["poemsCount"], 1);
    let poet_slugs = h
        .get(&format!("/v1/translations/{LOCALE}/poets/slugs"))
        .await
        .json();
    assert!(slugs(&poet_slugs).contains(&f.poet));

    owner
        .run(
            "INSERT INTO public.feeling_translations (feeling_id, locale, name) \
             SELECT id, $2, 'A test feeling' FROM public.feelings WHERE slug = $1",
            &[&f.feeling, LOCALE],
        )
        .await;
    let feelings = h
        .get(&format!("/v1/translations/{LOCALE}/feelings"))
        .await
        .json();
    assert!(slugs(&feelings).contains(&f.feeling));
    let verses = h
        .get(&format!(
            "/v1/translations/{LOCALE}/feelings/{}/verses",
            f.feeling
        ))
        .await
        .json();
    assert_eq!(verses["data"][0]["poem"]["slug"], f.poem.as_str());

    assert_eq!(
        h.get(&format!("/v1/translations/{LOCALE}/words/{}", f.ending))
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    owner
        .run(
            "INSERT INTO public.word_ending_translations (ending, locale, description) \
             SELECT ending, $2, 'A test ending' FROM public.word_endings WHERE slug = $1",
            &[&f.ending, LOCALE],
        )
        .await;
    owner
        .run(
            "INSERT INTO public.word_glosses (word, locale, gloss) \
             SELECT w.word, $2, 'a test gloss' FROM public.word_ending_words w \
             JOIN public.word_endings e ON e.ending = w.ending \
             WHERE e.slug = $1 AND w.rank = 1",
            &[&f.ending, LOCALE],
        )
        .await;
    let words = h
        .get(&format!("/v1/translations/{LOCALE}/words"))
        .await
        .json();
    assert!(slugs(&words).contains(&f.ending));
    let glossed = h
        .get(&format!(
            "/v1/translations/{LOCALE}/words/{}/words",
            f.ending
        ))
        .await
        .json();
    assert_eq!(glossed["data"][0]["gloss"], "a test gloss");
    assert!(glossed["data"][1].get("gloss").is_none());

    let all = h.get("/v1/translations").await.json();
    let mine = all["data"]
        .as_array()
        .and_then(|items| items.iter().find(|item| item["locale"] == LOCALE))
        .cloned()
        .unwrap_or_default();
    assert_eq!(mine["counts"]["poems"], 1);
    assert_eq!(mine["counts"]["poets"], 1);
    assert_eq!(mine["counts"]["meters"], 1);
    assert_eq!(mine["counts"]["feelings"], 1);
    assert_eq!(mine["counts"]["words"], 1);

    assert_eq!(
        h.get(&arabic_path).await.body,
        arabic_before,
        "a translation leaves the Arabic poem unchanged"
    );
}

#[tokio::test]
async fn translated_pages_exist_only_when_their_rows_do() {
    let Some(h) = harness().await else { return };
    let Some(owner) = Owner::connect() else {
        return;
    };
    owner.clear().await;
    let f = fixture(&h).await;
    let outcome = tokio::spawn({
        let h = h.clone();
        let owner = Owner {
            pool: owner.pool.clone(),
        };
        async move { check(&h, &owner, &f).await }
    })
    .await;
    owner.clear().await;
    if let Err(error) = outcome {
        std::panic::resume_unwind(error.into_panic());
    }
}
