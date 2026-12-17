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
    "word_meanings",
    "published_locales",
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
    pool: qafiyah_api::database::PgPool,
}

impl Owner {
    fn connect() -> Option<Self> {
        let Ok(url) = std::env::var("QAFIYAH_TEST_DATABASE_ADMIN_URL") else {
            eprintln!("skipping: QAFIYAH_TEST_DATABASE_ADMIN_URL is not set");
            return None;
        };
        let pool = qafiyah_api::database::pool(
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

fn primary_of(f: &Fixture) -> &str {
    f.variant
        .as_ref()
        .map_or("", |(primary, _)| primary.as_str())
}

struct Fixture {
    poem: String,
    poet: String,
    variant: Option<(String, String)>,
    feeling: String,
    feeling_poem: String,
    ending: String,
    longer: String,
    word: String,
}

async fn fixture(h: &Harness) -> Fixture {
    let poem = h
        .text(
            "SELECT p.slug AS value FROM public.poems p JOIN public.poets a ON a.id = p.poet_id \
             WHERE NOT p.is_hidden AND NOT a.is_hidden AND p.variant_of_id IS NULL \
             AND EXISTS (SELECT 1 FROM public.related_poems r WHERE r.poem_id = p.id) \
             ORDER BY p.id LIMIT 1",
            &[],
        )
        .await
        .expect("a primary poem that is not hidden, with related poems");
    let poet = h
        .text(
            "SELECT a.slug AS value FROM public.poems p JOIN public.poets a ON a.id = p.poet_id WHERE p.slug = $1",
            &[&poem],
        )
        .await
        .expect("the poem's poet");
    let variant = h
        .pair(
            "SELECT p.slug AS first, r.slug AS second FROM public.poems r \
             JOIN public.poems p ON p.id = r.variant_of_id \
             WHERE NOT r.is_hidden AND NOT p.is_hidden ORDER BY r.id LIMIT 1",
            &[],
        )
        .await;
    let (feeling, feeling_poem) = h
        .pair(
            "SELECT e.slug AS first, p.slug AS second FROM public.feeling_branch_verses f \
             JOIN public.feelings e ON e.id = f.feeling_id JOIN public.poems p ON p.id = f.poem_id \
             ORDER BY f.feeling_id, f.rank LIMIT 1",
            &[],
        )
        .await
        .expect("a feeling and the poem of its first verse");
    let (ending, longer) = h
        .pair(
            "SELECT p.slug AS first, c.slug AS second FROM public.word_endings p \
             JOIN public.word_endings c ON c.parent_ending = p.ending \
             WHERE p.parent_ending IS NULL ORDER BY p.word_count DESC, c.word_count DESC LIMIT 1",
            &[],
        )
        .await
        .expect("a one-letter ending and a longer one");
    let word = h
        .text(
            "SELECT w.word AS value FROM public.word_ending_words w JOIN public.word_endings e ON e.ending = w.ending \
             WHERE e.slug = $1 ORDER BY w.rank LIMIT 1",
            &[&ending],
        )
        .await
        .expect("a word of the ending");
    Fixture {
        poem,
        poet,
        variant,
        feeling,
        feeling_poem,
        ending,
        longer,
        word,
    }
}

async fn load(owner: &Owner, f: &Fixture) {
    owner
        .run(
            "INSERT INTO public.published_locales (locale) VALUES ($1)",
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
             WHERE p.variant_of_id IS NULL AND (p.slug IN ($2, $3, $5) \
             OR p.poet_id = (SELECT id FROM public.poets WHERE slug = $4) \
             OR p.id IN (SELECT r.related_poem_id FROM public.related_poems r JOIN public.poems q ON q.id = r.poem_id WHERE q.slug = $2))",
            &[LOCALE, &f.poem, primary_of(f), &f.poet, &f.feeling_poem],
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
            "INSERT INTO public.poet_translations (poet_id, locale, name, biography) \
             SELECT a.id, $1, 'zy ' || a.slug, CASE WHEN a.biography IS NULL THEN NULL ELSE 'zy biography' END FROM public.poets a",
            &[LOCALE],
        )
        .await;
    owner
        .run(
            "INSERT INTO public.feeling_translations (feeling_id, locale, name, description) \
             SELECT id, $1, 'zy ' || slug, 'zy about ' || slug FROM public.feelings",
            &[LOCALE],
        )
        .await;
    owner
        .run(
            "INSERT INTO public.word_ending_translations (ending, locale, label, description) \
             SELECT ending, $1, 'zy label', 'zy about ' || slug FROM public.word_endings WHERE parent_ending IS NULL",
            &[LOCALE],
        )
        .await;
    owner
        .run(
            "INSERT INTO public.word_meanings (word, locale, meaning) VALUES ($2, $1, 'zy meaning')",
            &[LOCALE, &f.word],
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
        poem["preview"]
            .as_str()
            .is_some_and(|preview| preview.starts_with("zy first 1 * zy second"))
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
    for field in ["totalCount", "nextCursor", "previousCursor"] {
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
async fn check_variants(h: &Harness, f: &Fixture) {
    let Some((primary, variant)) = &f.variant else {
        return;
    };
    let arabic = h.get(&format!("/v1/poems/{primary}")).await.json();
    let body = h
        .get(&format!("/v1/poems/{primary}?locale={LOCALE}"))
        .await
        .json();
    assert_eq!(
        body["data"]["variants"], arabic["data"]["variants"],
        "a variant keeps its Arabic title"
    );
    let variant = h.get(&format!("/v1/poems/{variant}?locale={LOCALE}")).await;
    assert_eq!(variant.status, StatusCode::OK);
    assert_eq!(variant.header("content-language"), Some("ar"));
    assert!(variant.json()["data"].get("translation").is_none());
}

#[expect(clippy::indexing_slicing, reason = "a missing field is a failed test")]
async fn check_poets_and_terms(h: &Harness, f: &Fixture) {
    let arabic = h.get(&format!("/v1/poets/{}", f.poet)).await.json();
    let sent = h
        .get(&format!("/v1/poets/{}?locale={LOCALE}", f.poet))
        .await;
    assert_eq!(sent.header("content-language"), Some(LOCALE));
    let poet = &sent.json()["data"];
    assert_eq!(poet["name"], format!("zy {}", f.poet));
    let era = poet["era"]["slug"].as_str().expect("an era");
    assert_eq!(poet["era"]["name"], format!("zy {era}"));
    assert_eq!(
        poet["translation"]["original"]["name"],
        arabic["data"]["name"]
    );
    let biography = if arabic["data"]["biography"].is_string() {
        Value::from("zy biography")
    } else {
        Value::Null
    };
    assert_eq!(
        poet.get("biography").cloned().unwrap_or(Value::Null),
        biography
    );
    let list = h.get(&format!("/v1/poets?locale={LOCALE}")).await;
    assert_eq!(list.header("content-language"), Some(LOCALE));
    for item in list.json()["data"].as_array().expect("poets") {
        let slug = item["slug"].as_str().expect("a slug");
        assert_eq!(item["name"], format!("zy {slug}"));
    }
    for kind in [
        "eras",
        "meters",
        "rhymes",
        "themes",
        "collections",
        "poem-types",
    ] {
        let sent = h.get(&format!("/v1/{kind}?locale={LOCALE}")).await;
        assert_eq!(sent.header("content-language"), Some(LOCALE), "{kind}");
        let body = sent.json();
        let first = &body["data"][0];
        let slug = first["slug"].as_str().expect("a slug");
        assert_eq!(first["name"], format!("zy {slug}"), "{kind}");
        let arabic = h.get(&format!("/v1/{kind}/{slug}")).await.json();
        let one = h
            .get(&format!("/v1/{kind}/{slug}?locale={LOCALE}"))
            .await
            .json();
        assert_eq!(one["data"]["name"], format!("zy {slug}"), "{kind}");
        assert_eq!(
            one["data"]["translation"]["original"]["name"], arabic["data"]["name"],
            "{kind}"
        );
    }
}

#[expect(clippy::indexing_slicing, reason = "a missing field is a failed test")]
async fn check_feelings_and_word_endings(h: &Harness, f: &Fixture) {
    let list = h.get(&format!("/v1/feelings?locale={LOCALE}")).await.json();
    for item in list["data"].as_array().expect("feelings") {
        let slug = item["slug"].as_str().expect("a slug");
        assert_eq!(item["name"], format!("zy {slug}"));
    }
    let one = h
        .get(&format!("/v1/feelings/{}?locale={LOCALE}", f.feeling))
        .await
        .json();
    assert_eq!(
        one["data"]["translation"]["description"],
        format!("zy about {}", f.feeling)
    );
    let verses = h
        .get(&format!(
            "/v1/feelings/{}/verses?locale={LOCALE}",
            f.feeling
        ))
        .await;
    assert_eq!(verses.header("content-language"), Some(LOCALE));
    let first = &verses.json()["data"][0];
    assert_eq!(first["poem"]["slug"], f.feeling_poem.as_str());
    assert_eq!(first["poem"]["title"], format!("zy {}", f.feeling_poem));
    assert_eq!(first["parts"][0], format!("zy first {}", first["position"]));
    assert_eq!(
        first["feeling"]["name"]
            .as_str()
            .map(|name| name.starts_with("zy ")),
        Some(true)
    );

    let words = h
        .get(&format!("/v1/word-endings?locale={LOCALE}"))
        .await
        .json();
    for item in words["data"].as_array().expect("endings") {
        assert_eq!(item["translation"]["label"], "zy label");
    }
    let ending = h
        .get(&format!("/v1/word-endings/{}?locale={LOCALE}", f.ending))
        .await;
    assert_eq!(ending.header("content-language"), Some(LOCALE));
    assert_eq!(
        ending.json()["data"]["translation"]["description"],
        format!("zy about {}", f.ending)
    );
    let longer = h
        .get(&format!("/v1/word-endings/{}?locale={LOCALE}", f.longer))
        .await;
    assert_eq!(longer.header("content-language"), Some("ar"));
    assert!(longer.json()["data"].get("translation").is_none());
    let translated_words = h
        .get(&format!(
            "/v1/word-endings/{}/words?locale={LOCALE}",
            f.ending
        ))
        .await
        .json();
    assert_eq!(translated_words["data"][0]["word"], f.word.as_str());
    assert_eq!(translated_words["data"][0]["meaning"], "zy meaning");
}

async fn check_arabic_unchanged(h: &Harness, f: &Fixture) {
    for path in [
        format!("/v1/poets/{}", f.poet),
        "/v1/poets".to_string(),
        "/v1/meters".to_string(),
        "/v1/themes/alhikma".to_string(),
        "/v1/poem-types".to_string(),
        "/v1/feelings".to_string(),
        format!("/v1/feelings/{}", f.feeling),
        format!("/v1/feelings/{}/verses", f.feeling),
        "/v1/word-endings".to_string(),
        format!("/v1/word-endings/{}", f.ending),
        format!("/v1/word-endings/{}/words", f.ending),
        format!("/v1/poems/{}", f.poem),
        format!("/v1/poems?poet={}", f.poet),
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
    let bad = h.get("/v1/meters?locale=EN").await;
    assert_eq!(bad.status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn the_locale_parameter_translates_every_read_route() {
    let (Some(h), Some(owner)) = (harness().await, Owner::connect()) else {
        return;
    };
    let f = fixture(&h).await;
    owner.clear().await;
    check_arabic_unchanged(&h, &f).await;
    load(&owner, &f).await;
    check_detail(&h, &f).await;
    check_list(&h, &f).await;
    check_variants(&h, &f).await;
    check_poets_and_terms(&h, &f).await;
    check_feelings_and_word_endings(&h, &f).await;
    check_arabic_unchanged(&h, &f).await;
    owner.clear().await;
}
