use std::time::Duration;

use axum::http::StatusCode;
use diesel::sql_types::Text;
use diesel_async::RunQueryDsl;
use serde_json::Value;

use crate::{Harness, harness};

const LOCALE: &str = "zy";

const TABLES: [&str; 13] = [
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
    "translation_locales",
];

const TERMS: [(&str, &str); 6] = [
    ("era", "eras"),
    ("meter", "meters"),
    ("rhyme", "rhymes"),
    ("theme", "themes"),
    ("collection", "collections"),
    ("poem_type", "poem_types"),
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

struct Fixture {
    poem: String,
    poet: String,
    primary: String,
    recension: String,
}

async fn fixture(h: &Harness) -> Fixture {
    let poem = h
        .text(
            "SELECT p.slug AS value FROM public.poems p JOIN public.poets a ON a.id = p.poet_id \
             WHERE NOT p.is_hidden AND NOT a.is_hidden AND p.recension_of_id IS NULL \
             AND EXISTS (SELECT 1 FROM public.poem_relations r WHERE r.poem_id = p.id) \
             ORDER BY p.id LIMIT 1",
            &[],
        )
        .await
        .expect("a shown poem with related poems");
    let poet = h
        .text(
            "SELECT a.slug AS value FROM public.poems p JOIN public.poets a ON a.id = p.poet_id WHERE p.slug = $1",
            &[&poem],
        )
        .await
        .expect("the poem's poet");
    let (primary, recension) = h
        .pair(
            "SELECT p.slug AS first, r.slug AS second FROM public.poems r \
             JOIN public.poems p ON p.id = r.recension_of_id \
             WHERE NOT r.is_hidden AND NOT p.is_hidden ORDER BY r.id LIMIT 1",
            &[],
        )
        .await
        .expect("a recension and its primary");
    Fixture {
        poem,
        poet,
        primary,
        recension,
    }
}

async fn load(owner: &Owner, f: &Fixture) {
    owner
        .run(
            "INSERT INTO public.translation_locales (locale) VALUES ($1)",
            &[LOCALE],
        )
        .await;
    for (entity, table) in TERMS {
        owner
            .run(
                &format!(
                    "INSERT INTO public.{entity}_translations ({entity}_id, locale, name) \
                     SELECT id, $1, 'zy ' || slug FROM public.{table}"
                ),
                &[LOCALE],
            )
            .await;
    }
    owner
        .run(
            "INSERT INTO public.poem_translations (poem_id, locale, title, translator) \
             SELECT p.id, $1, 'zy ' || p.slug, 'zy translator' FROM public.poems p \
             WHERE p.recension_of_id IS NULL AND (p.slug IN ($2, $3) \
             OR p.poet_id = (SELECT id FROM public.poets WHERE slug = $4) \
             OR p.id IN (SELECT r.related_id FROM public.poem_relations r JOIN public.poems q ON q.id = r.poem_id WHERE q.slug = $2))",
            &[LOCALE, &f.poem, &f.primary, &f.poet],
        )
        .await;
    owner
        .run(
            "INSERT INTO public.poem_translation_verses (poem_id, locale, position, content) \
             SELECT v.poem_id, $1, v.position, 'zy first ' || v.position || '*zy second' \
             FROM public.poem_verses v JOIN public.poem_translations t ON t.poem_id = v.poem_id AND t.locale = $1",
            &[LOCALE],
        )
        .await;
    owner
        .run(
            "INSERT INTO public.poet_translations (poet_id, locale, name) \
             SELECT a.id, $1, 'zy ' || a.slug FROM public.poets a \
             WHERE a.id IN (SELECT p.poet_id FROM public.poems p JOIN public.poem_translations t ON t.poem_id = p.id AND t.locale = $1)",
            &[LOCALE],
        )
        .await;
}

fn strings(value: &Value, field: &str) -> Vec<String> {
    value
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.get(field).and_then(Value::as_str).map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

#[expect(clippy::indexing_slicing, reason = "a missing field is a failed test")]
async fn check_detail(h: &Harness, f: &Fixture) {
    let arabic = h.get(&format!("/v1/poems/{}", f.poem)).await.json();
    let sent = h
        .get(&format!("/v1/poems/{}?locale={LOCALE}", f.poem))
        .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.header("content-language"), Some(LOCALE));
    let body = sent.json();
    let poem = &body["data"];
    assert_eq!(poem["title"], format!("zy {}", f.poem));
    assert_eq!(poem["verses"][0][0], "zy first 1");
    assert_eq!(poem["verses"][0][1], "zy second");
    assert!(
        poem["sample"]
            .as_str()
            .is_some_and(|sample| sample.starts_with("zy first 1 * zy second"))
    );
    assert_eq!(poem["poet"]["name"], format!("zy {}", f.poet));
    for field in ["era", "meter", "theme", "rhyme", "poemType"] {
        assert_eq!(
            poem[field]["name"],
            format!("zy {}", poem[field]["slug"].as_str().expect("a slug")),
            "{field}"
        );
    }
    for item in poem["relatedPoems"].as_array().expect("related poems") {
        let slug = item["slug"].as_str().expect("a slug");
        assert_eq!(item["title"], format!("zy {slug}"), "related {slug}");
    }
    assert_eq!(poem["translation"]["locale"], LOCALE);
    assert_eq!(poem["translation"]["translator"], "zy translator");
    assert_eq!(
        poem["translation"]["original"]["title"],
        arabic["data"]["title"]
    );
    assert_eq!(
        poem["translation"]["original"]["poetName"],
        arabic["data"]["poet"]["name"]
    );
    assert_eq!(poem["verseCount"], arabic["data"]["verseCount"]);
}

#[expect(clippy::indexing_slicing, reason = "a missing field is a failed test")]
async fn check_list(h: &Harness, f: &Fixture) {
    let path = format!("/v1/poems?poet={}", f.poet);
    let arabic = h.get(&path).await.json();
    let sent = h.get(&format!("{path}&locale={LOCALE}")).await;
    assert_eq!(sent.header("content-language"), Some(LOCALE));
    let body = sent.json();
    assert_eq!(
        strings(&body["data"], "slug"),
        strings(&arabic["data"], "slug")
    );
    for field in ["total", "next", "prev"] {
        assert_eq!(body[field], arabic[field], "{field}");
    }
    for item in body["data"].as_array().expect("items") {
        let slug = item["slug"].as_str().expect("a slug");
        assert_eq!(item["title"], format!("zy {slug}"));
        assert_eq!(item["poet"]["name"], format!("zy {}", f.poet));
        let meter = item["meter"]["slug"].as_str().expect("a meter");
        assert_eq!(item["meter"]["name"], format!("zy {meter}"));
    }
}

#[expect(clippy::indexing_slicing, reason = "a missing field is a failed test")]
async fn check_recensions(h: &Harness, f: &Fixture) {
    let arabic = h.get(&format!("/v1/poems/{}", f.primary)).await.json();
    let body = h
        .get(&format!("/v1/poems/{}?locale={LOCALE}", f.primary))
        .await
        .json();
    assert_eq!(
        body["data"]["recensions"], arabic["data"]["recensions"],
        "a recension keeps its Arabic title"
    );
    let recension = h
        .get(&format!("/v1/poems/{}?locale={LOCALE}", f.recension))
        .await;
    assert_eq!(recension.status, StatusCode::OK);
    assert_eq!(recension.header("content-language"), Some("ar"));
    assert!(recension.json()["data"].get("translation").is_none());
}

async fn check_arabic_unchanged(h: &Harness, f: &Fixture) {
    for path in [
        format!("/v1/poems/{}", f.poem),
        format!("/v1/poems?poet={}", f.poet),
        "/v1/poems/slugs".to_string(),
        "/v1/poems/count".to_string(),
        format!("/v1/poems/facets?poet={}", f.poet),
    ] {
        let plain = h.get(&path).await;
        let separator = if path.contains('?') { '&' } else { '?' };
        for locale in ["ar", "fr"] {
            let other = h.get(&format!("{path}{separator}locale={locale}")).await;
            assert_eq!(other.status, StatusCode::OK, "{path} {locale}");
            assert_eq!(other.body, plain.body, "{path} {locale}");
            assert_eq!(
                other.header("content-language"),
                Some("ar"),
                "{path} {locale}"
            );
        }
        assert!(!plain.body.contains("\"translation\""), "{path}");
    }
    let bad = h.get("/v1/poems/count?locale=EN").await;
    assert_eq!(bad.status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn the_locale_parameter_translates_poem_responses() {
    let (Some(h), Some(owner)) = (harness().await, Owner::connect()) else {
        return;
    };
    let f = fixture(&h).await;
    owner.clear().await;
    check_arabic_unchanged(&h, &f).await;
    load(&owner, &f).await;
    check_detail(&h, &f).await;
    check_list(&h, &f).await;
    check_recensions(&h, &f).await;
    check_arabic_unchanged(&h, &f).await;
    owner.clear().await;
}
