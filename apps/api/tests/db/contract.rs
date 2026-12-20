use std::collections::HashSet;

use axum::http::StatusCode;
use qafiyah_api::features::poems::repository::{PgPoemRepository, PoemRepository};
use qafiyah_api::features::taxonomies::repository::{PgTaxonomyRepository, TaxonomyRepository};
use qafiyah_api::http::pagination;
use qafiyah_api::http::pagination::Cursor;
use serde_json::Value;

use crate::{Harness, harness};

async fn h() -> Option<Harness> {
    harness().await
}

#[expect(clippy::expect_used, reason = "a missing total is a failed test")]
fn total_count(body: &Value) -> u64 {
    body.get("totalCount")
        .and_then(Value::as_u64)
        .expect("totalCount")
}

fn after(id: i64) -> String {
    pagination::encode_cursor(Cursor::After(i32::try_from(id).unwrap_or(i32::MAX)))
}

#[tokio::test]
async fn every_list_operation_returns_a_list_response_whose_counts_agree() {
    let Some(h) = h().await else { return };
    for path in [
        "/v1/meters",
        "/v1/rhymes",
        "/v1/eras",
        "/v1/themes",
        "/v1/collections",
        "/v1/poem-types",
    ] {
        let sent = h.get(path).await;
        assert_eq!(sent.status, StatusCode::OK, "{path}: {}", sent.body);
        let body = sent.json();
        let data = body["data"].as_array().expect("data");
        assert!(!data.is_empty(), "{path} is empty on this dump");
        assert_eq!(
            body.as_object().map(|response| response.len()),
            Some(1),
            "{path} has only data"
        );
        assert!(
            data.iter()
                .all(|row| row["poemCount"].as_i64().is_some() && row["slug"].as_str().is_some())
        );
    }
}

#[tokio::test]
async fn a_detail_read_for_a_listed_slug_matches_the_list_row_and_an_unknown_slug_is_404() {
    let Some(h) = h().await else { return };
    for (list, detail, resource) in [
        ("/v1/meters", "/v1/meters/{}", "Meter"),
        ("/v1/rhymes", "/v1/rhymes/{}", "Rhyme"),
        ("/v1/eras", "/v1/eras/{}", "Era"),
        ("/v1/themes", "/v1/themes/{}", "Theme"),
        ("/v1/collections", "/v1/collections/{}", "Collection"),
        ("/v1/poem-types", "/v1/poem-types/{}", "Poem type"),
    ] {
        let first = h.get(list).await.json()["data"][0].clone();
        let slug = first["slug"].as_str().expect("slug");
        let sent = h.get(&detail.replace("{}", slug)).await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.json()["data"], first);
        let missing = h.get(&detail.replace("{}", "zzzzzzzz")).await;
        assert_eq!(missing.status, StatusCode::NOT_FOUND);
        assert_eq!(missing.json()["detail"], format!("{resource} not found"));
    }
}

#[tokio::test]
async fn poems_paginate_consistently_with_the_count_and_the_slug_stream() {
    let Some(h) = h().await else { return };
    let count = h.get("/v1/poems/count").await.json()["data"]["totalCount"]
        .as_u64()
        .expect("totalCount");
    let page1 = h.get("/v1/poems").await.json();
    assert_eq!(total_count(&page1), count);
    assert_eq!(
        page1["data"].as_array().map(Vec::len),
        Some(usize::try_from(count.min(30)).expect("fits usize"))
    );
    assert!(page1["previousCursor"].is_null());
    assert_eq!(page1["nextCursor"].is_string(), count > 30);
    for old in ["total", "next", "prev"] {
        assert!(page1.get(old).is_none(), "{old}");
    }
    let past = h
        .get(&format!("/v1/poems?cursor={}", after(i64::from(i32::MAX))))
        .await;
    assert_eq!(
        past.status,
        StatusCode::OK,
        "a cursor past the last poem gives an empty page, not an error (pinned)"
    );
    let past = past.json();
    assert!(past["data"].as_array().expect("data").is_empty());
    assert!(past["nextCursor"].is_null() && past["previousCursor"].is_null());
    for wrong in ["2", "eyJvZmZzZXQiOjIwfQ", "e30", "not%20a%20cursor"] {
        let refused = h.get(&format!("/v1/poems?cursor={wrong}")).await;
        assert_eq!(refused.status, StatusCode::BAD_REQUEST, "{wrong}");
        assert!(
            refused.json()["detail"]
                .as_str()
                .is_some_and(|detail| detail.contains("`cursor`")),
            "{wrong}: {}",
            refused.body
        );
    }
    let slugs = h.get("/v1/poems/slugs").await.json();
    assert_eq!(total_count(&slugs), count);
    assert_eq!(slugs["nextCursor"].is_string(), count > 45_000);
    let listed: Vec<&str> = slugs["data"]
        .as_array()
        .expect("slugs")
        .iter()
        .filter_map(Value::as_str)
        .collect();
    assert_eq!(
        u64::try_from(listed.len()).expect("fits u64"),
        count.min(45_000)
    );
    let unique: HashSet<&str> = listed.iter().copied().collect();
    assert_eq!(
        unique.len(),
        listed.len(),
        "slugs stream without duplicates"
    );
}

#[tokio::test]
async fn a_poem_carries_verses_prosody_and_previous_and_next_poems_that_point_back() {
    let Some(h) = h().await else { return };
    let slug = h.get("/v1/poems").await.json()["data"][0]["slug"]
        .as_str()
        .expect("slug")
        .to_string();
    let sent = h.get(&format!("/v1/poems/{slug}")).await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let poem = sent.json()["data"].clone();
    assert_eq!(poem["slug"], slug);
    let verses = poem["verses"].as_array().expect("verses");
    assert!(!verses.is_empty());
    assert!(
        verses
            .iter()
            .all(|v| v.as_array().is_some_and(|entry| !entry.is_empty()))
    );
    assert_eq!(
        usize::try_from(poem["verseCount"].as_u64().expect("count")).expect("fits usize"),
        verses.len()
    );
    for key in ["poet", "era", "meter", "theme", "rhyme", "poemType"] {
        assert!(poem[key]["slug"].as_str().is_some(), "{key}");
    }
    assert!(poem["relatedPoems"].as_array().expect("related").len() <= 10);
    if let Some(next) = poem["nextPoem"]["slug"].as_str() {
        let next_poem = h.get(&format!("/v1/poems/{next}")).await.json()["data"].clone();
        assert_eq!(
            next_poem["previousPoem"]["slug"], slug,
            "nextPoem.previousPoem must point back"
        );
    }
    assert_eq!(h.get("/v1/poems/zzzz").await.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_stored_verses_add_up_to_the_verse_counts_of_all_poems() {
    let Some(h) = h().await else { return };
    let matches = h
        .flag(
            "SELECT (SELECT coalesce(sum(verse_count), 0) FROM public.poems) = \
         (SELECT count(*) FROM public.poem_verses) AS value",
            &[],
        )
        .await;
    assert!(matches);
}

#[tokio::test]
async fn every_sampled_poem_returns_as_many_entries_as_its_verse_count() {
    let Some(h) = h().await else { return };
    let sample = h
        .texts(
            "SELECT slug || ':' || shape AS value FROM ( \
           SELECT DISTINCT ON (t.id, s.shape) c.slug, c.id, s.shape FROM public.poem_types t \
           CROSS JOIN LATERAL ( \
             SELECT p.id, p.slug FROM public.poems p JOIN public.poets pt ON pt.id = p.poet_id \
             WHERE p.poem_type_id = t.id AND NOT p.is_hidden AND NOT pt.is_hidden \
             ORDER BY p.id LIMIT 300) c \
           CROSS JOIN LATERAL ( \
             SELECT CASE WHEN bool_or(v.content NOT LIKE '%*%') THEN 'one_part' \
                         WHEN bool_or(v.content LIKE '%*%*%') THEN 'more' \
                         ELSE 'two_parts' END AS shape \
             FROM public.poem_verses pv JOIN public.verses v ON v.id = pv.verse_id \
             WHERE pv.poem_id = c.id) s \
           WHERE s.shape IS NOT NULL ORDER BY t.id, s.shape, c.id) picked ORDER BY id",
            &[],
        )
        .await;
    let shapes: HashSet<&str> = sample
        .iter()
        .filter_map(|picked| picked.split_once(':').map(|(_, shape)| shape))
        .collect();
    assert!(
        shapes.contains("one_part") && shapes.contains("two_parts"),
        "{sample:?}"
    );
    for picked in &sample {
        let slug = picked
            .split_once(':')
            .map_or(picked.as_str(), |(slug, _)| slug);
        let sent = h.get(&format!("/v1/poems/{slug}")).await;
        assert_eq!(sent.status, StatusCode::OK, "{slug}: {}", sent.body);
        let poem = sent.json()["data"].clone();
        let entries: Vec<String> = poem["verses"]
            .as_array()
            .expect("verses")
            .iter()
            .map(|entry| {
                entry
                    .as_array()
                    .expect("an entry")
                    .iter()
                    .map(|part| part.as_str().expect("a part"))
                    .collect::<Vec<_>>()
                    .join("*")
            })
            .collect();
        let rows = h
            .texts(
                "SELECT v.content AS value FROM public.poem_verses pv \
             JOIN public.verses v ON v.id = pv.verse_id JOIN public.poems p ON p.id = pv.poem_id \
             WHERE p.slug = $1 ORDER BY pv.position",
                &[slug],
            )
            .await;
        assert_eq!(entries, rows, "{slug}");
        assert_eq!(
            poem["verseCount"].as_u64(),
            u64::try_from(entries.len()).ok(),
            "{slug}"
        );
    }
}

#[tokio::test]
async fn every_poem_filter_narrows_the_list_to_a_subset_of_the_unfiltered_total() {
    let Some(h) = h().await else { return };
    let unfiltered = h.get("/v1/poems").await.json();
    let unfiltered_total = total_count(&unfiltered);
    let first = unfiltered["data"][0].clone();
    let poet = first["poet"]["slug"].as_str().expect("poet").to_string();
    let meter = first["meter"]["slug"].as_str().expect("meter").to_string();
    let first_slug = |list: &str| {
        let h = &h;
        let list = list.to_string();
        async move {
            h.get(&list).await.json()["data"][0]["slug"]
                .as_str()
                .expect("slug")
                .to_string()
        }
    };
    let era = first_slug("/v1/eras").await;
    let theme = first_slug("/v1/themes").await;
    let rhyme = first_slug("/v1/rhymes").await;
    let collection = first_slug("/v1/collections").await;
    for query in [
        format!("poet={poet}"),
        format!("meter={meter}"),
        format!("era={era}"),
        format!("theme={theme}"),
        format!("rhyme={rhyme}"),
        format!("collection={collection}"),
        format!("poet={poet}&meter={meter}&era={era}"),
    ] {
        let sent = h.get(&format!("/v1/poems?{query}")).await;
        assert_eq!(sent.status, StatusCode::OK, "{query}: {}", sent.body);
        let body = sent.json();
        let filtered = total_count(&body);
        assert!(filtered <= unfiltered_total, "{query}");
        if query == format!("poet={poet}") {
            assert!(filtered >= 1);
            assert!(
                body["data"]
                    .as_array()
                    .expect("data")
                    .iter()
                    .all(|row| row["poet"]["slug"] == poet.as_str())
            );
        }
    }
    let twice = h
        .get(&format!("/v1/poems?meter={meter}&meter={meter}"))
        .await
        .json();
    let once = h.get(&format!("/v1/poems?meter={meter}")).await.json();
    assert_eq!(total_count(&twice), total_count(&once));
}

#[tokio::test]
async fn a_poem_filter_that_matches_nothing_lists_an_empty_page() {
    let Some(h) = h().await else { return };
    let first = h.get("/v1/poems").await.json()["data"][0].clone();
    let meter = first["meter"]["slug"].as_str().expect("meter").to_string();
    for query in [
        "meter=zzzzz".to_string(),
        "poet=Zzzz".to_string(),
        "theme=zzzzz&theme=yyyyy".to_string(),
        format!("meter={meter}&rhyme=zzzzz"),
    ] {
        let sent = h.get(&format!("/v1/poems?{query}")).await;
        assert_eq!(sent.status, StatusCode::OK, "{query}: {}", sent.body);
        let body = sent.json();
        assert_eq!(total_count(&body), 0, "{query}");
        assert_eq!(body["data"].as_array().map(Vec::len), Some(0), "{query}");
    }
}

#[tokio::test]
async fn two_meters_list_the_poems_of_either_one() {
    let Some(h) = h().await else { return };
    let meters = h.get("/v1/meters").await.json();
    let slug = |index: usize| {
        meters["data"][index]["slug"]
            .as_str()
            .expect("meter")
            .to_string()
    };
    let (a, b) = (slug(0), slug(1));
    let total_count_of = |query: String| {
        let h = &h;
        async move { total_count(&h.get(&format!("/v1/poems?{query}")).await.json()) }
    };
    let either = total_count_of(format!("meter={a}&meter={b}")).await;
    let sum =
        total_count_of(format!("meter={a}")).await + total_count_of(format!("meter={b}")).await;
    assert_eq!(either, sum);
}

#[tokio::test]
async fn poets_are_listed_by_count_readable_by_slug_and_streamed_for_sitemaps() {
    let Some(h) = h().await else { return };
    let list = h.get("/v1/poets").await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    let body = list.json();
    let counts: Vec<i64> = body["data"]
        .as_array()
        .expect("data")
        .iter()
        .map(|p| p["poemCount"].as_i64().expect("count"))
        .collect();
    let mut sorted = counts.clone();
    sorted.sort_unstable_by(|a, b| b.cmp(a));
    assert_eq!(counts, sorted, "ordered by poem count descending");
    let slug = body["data"][0]["slug"].as_str().expect("slug");
    let detail = h.get(&format!("/v1/poets/{slug}")).await;
    assert_eq!(detail.status, StatusCode::OK);
    assert_eq!(detail.json()["data"]["slug"], slug);
    assert_eq!(h.get("/v1/poets/zzzz").await.status, StatusCode::NOT_FOUND);
    let stream = h.get("/v1/poets/slugs").await.json();
    assert!(
        stream["data"]
            .as_array()
            .is_some_and(|slugs| slugs.len() <= 45_000)
    );
    assert!(stream["previousCursor"].is_null());
    assert!(
        stream["data"]
            .as_array()
            .expect("slugs")
            .iter()
            .all(|e| e["hasAvatar"].is_boolean())
    );
    let era = h.get("/v1/eras").await.json()["data"][0]["slug"]
        .as_str()
        .expect("era")
        .to_string();
    let filtered = h.get(&format!("/v1/poets?era={era}")).await;
    assert_eq!(filtered.status, StatusCode::OK);
    let named = h
        .get("/v1/poets?query=%D8%A7%D9%84%D9%85%D8%AA%D9%86%D8%A8%D9%8A")
        .await;
    assert_eq!(named.status, StatusCode::OK);
}

#[tokio::test]
async fn the_poets_list_matches_any_of_several_eras_and_none_for_an_unknown_era() {
    let Some(h) = h().await else { return };
    let eras = h.get("/v1/eras").await.json();
    let slugs: Vec<&str> = eras["data"]
        .as_array()
        .expect("eras")
        .iter()
        .filter_map(|era| era["slug"].as_str())
        .take(2)
        .collect();
    let [first, second] = slugs.as_slice() else {
        panic!("this dump has fewer than two eras");
    };
    let first_only = h.get(&format!("/v1/poets?era={first}")).await;
    assert_eq!(first_only.status, StatusCode::OK, "{}", first_only.body);
    let second_only = h.get(&format!("/v1/poets?era={second}")).await;
    assert_eq!(second_only.status, StatusCode::OK, "{}", second_only.body);
    let both = h.get(&format!("/v1/poets?era={first}&era={second}")).await;
    assert_eq!(both.status, StatusCode::OK, "{}", both.body);
    assert_eq!(
        total_count(&both.json()),
        total_count(&first_only.json()) + total_count(&second_only.json())
    );
    let unknown = h.get("/v1/poets?era=nosuchera").await;
    assert_eq!(unknown.status, StatusCode::OK, "{}", unknown.body);
    assert_eq!(total_count(&unknown.json()), 0);
}

#[expect(
    clippy::expect_used,
    reason = "a malformed facet list is a failed test"
)]
fn facet_total(list: &Value) -> i64 {
    list.as_array()
        .expect("a facet list")
        .iter()
        .map(|entry| entry["poemCount"].as_i64().expect("poemCount"))
        .sum()
}

#[tokio::test]
async fn a_poets_facets_partition_its_poems_and_narrow_under_each_other() {
    let Some(h) = h().await else { return };
    let poet = h.get("/v1/poets").await.json()["data"][0]["slug"]
        .as_str()
        .expect("slug")
        .to_string();
    let poem_count = h.get(&format!("/v1/poets/{poet}")).await.json()["data"]["poemCount"]
        .as_i64()
        .expect("poemCount");

    let sent = h.get(&format!("/v1/poems/facets?poet={poet}")).await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let facets = sent.json()["data"].clone();
    for kind in ["meters", "rhymes", "themes"] {
        assert_eq!(facet_total(&facets[kind]), poem_count, "{kind}");
        let counts: Vec<i64> = facets[kind]
            .as_array()
            .expect(kind)
            .iter()
            .map(|entry| entry["poemCount"].as_i64().expect("poemCount"))
            .collect();
        assert!(counts.iter().all(|count| *count > 0), "{kind}: {counts:?}");
        let mut sorted = counts.clone();
        sorted.sort_unstable_by(|a, b| b.cmp(a));
        assert_eq!(counts, sorted, "{kind} ordered by poem count descending");
    }

    let meter = facets["meters"][0]["slug"]
        .as_str()
        .expect("meter")
        .to_string();
    let narrowed = h
        .get(&format!("/v1/poems/facets?poet={poet}&meter={meter}"))
        .await
        .json()["data"]
        .clone();
    let matching = total_count(
        &h.get(&format!("/v1/poems?poet={poet}&meter={meter}"))
            .await
            .json(),
    );
    assert_eq!(
        narrowed["meters"], facets["meters"],
        "a facet ignores its own selection"
    );
    assert_eq!(
        facet_total(&narrowed["rhymes"]),
        i64::try_from(matching).expect("fits i64")
    );
    assert_eq!(
        facet_total(&narrowed["themes"]),
        i64::try_from(matching).expect("fits i64")
    );

    for (param, kind) in [("rhyme", "rhymes"), ("theme", "themes")] {
        let last = facets[kind]
            .as_array()
            .and_then(|list| list.last())
            .expect(kind)
            .clone();
        let slug = last["slug"].as_str().expect("slug");
        let narrowed = h
            .get(&format!("/v1/poems/facets?poet={poet}&{param}={slug}"))
            .await
            .json()["data"]
            .clone();
        assert_eq!(
            facet_total(&narrowed["meters"]),
            last["poemCount"].as_i64().expect("poemCount"),
            "{param}={slug} narrows the meters"
        );
    }

    let unused: Option<String> = h
        .text(
            "SELECT m.slug AS value FROM public.meters m WHERE NOT EXISTS \
         (SELECT 1 FROM public.poems p JOIN public.poets pt ON pt.id = p.poet_id \
          WHERE pt.slug = $1 AND p.meter_id = m.id AND p.variant_of_id IS NULL) \
         ORDER BY m.slug LIMIT 1",
            &[poet.as_str()],
        )
        .await;
    if let Some(unused) = unused {
        let kept = h
            .get(&format!("/v1/poems/facets?poet={poet}&meter={unused}"))
            .await
            .json()["data"]["meters"]
            .clone();
        let listed = kept
            .as_array()
            .expect("meters")
            .iter()
            .find(|entry| entry["slug"] == unused.as_str())
            .expect("a selected meter stays listed");
        assert_eq!(listed["poemCount"], 0);
    }

    assert_eq!(
        h.get("/v1/poems/facets?poet=zzzz").await.status,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn the_poet_slug_stream_leaves_out_poets_without_a_primary_poem() {
    let Some(h) = h().await else { return };
    let with_poems: i64 = h
        .count(
            "SELECT count(*) AS value FROM public.poets pt WHERE NOT pt.is_hidden AND EXISTS \
         (SELECT 1 FROM public.poems p WHERE p.poet_id = pt.id AND p.variant_of_id IS NULL)",
            &[],
        )
        .await;
    let stream = h.get("/v1/poets/slugs").await.json();
    assert_eq!(
        total_count(&stream),
        u64::try_from(with_poems).expect("fits u64")
    );
    assert_eq!(
        stream["data"].as_array().expect("slugs").len(),
        usize::try_from(with_poems).expect("fits usize"),
        "the first page lists every poet with poems"
    );
    let empty: Option<String> = h
        .text(
            "SELECT pt.slug AS value FROM public.poets pt WHERE NOT EXISTS \
         (SELECT 1 FROM public.poems p WHERE p.poet_id = pt.id AND p.variant_of_id IS NULL) \
         ORDER BY pt.slug LIMIT 1",
            &[],
        )
        .await;
    if let Some(empty) = empty {
        let listed = stream["data"].as_array().expect("slugs");
        assert!(listed.iter().all(|entry| entry["slug"] != empty.as_str()));
    }
}

#[tokio::test]
async fn a_former_poet_slug_redirects_permanently_to_the_kept_poet() {
    let Some(h) = h().await else { return };
    let pair: Option<(String, String)> = h
        .pair(
            "SELECT a.slug AS first, p.slug AS second FROM public.poet_former_slugs a \
         JOIN public.poets p ON p.id = a.poet_id ORDER BY a.slug LIMIT 1",
            &[],
        )
        .await;
    let Some((former_slug, kept)) = pair else {
        return;
    };

    let moved = h.get(&format!("/v1/poets/{former_slug}")).await;
    assert_eq!(moved.status, StatusCode::MOVED_PERMANENTLY);
    let expected = format!("/v1/poets/{kept}");
    assert_eq!(moved.header("location"), Some(expected.as_str()));

    let landed = h.get(&expected).await;
    assert_eq!(landed.status, StatusCode::OK);
    assert_eq!(landed.json()["data"]["slug"], kept.as_str());
}

#[tokio::test]
async fn a_slug_that_is_neither_a_poet_nor_a_former_slug_is_still_not_found() {
    let Some(h) = h().await else { return };
    let free: Option<String> = h
        .text(
            "SELECT c AS value FROM unnest(ARRAY['Qzqz','Zqzq','Xqxq','Qxqx']) AS c \
         WHERE NOT EXISTS (SELECT 1 FROM public.poets WHERE slug = c) \
         AND NOT EXISTS (SELECT 1 FROM public.poet_former_slugs WHERE slug = c) LIMIT 1",
            &[],
        )
        .await;
    let Some(free) = free else { return };
    assert_eq!(
        h.get(&format!("/v1/poets/{free}")).await.status,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn search_returns_both_page_responses_with_the_documented_result_shape() {
    let Some(h) = h().await else { return };
    let sent = h.get("/v1/search?query=%D8%AD%D8%A8").await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let body = sent.json();
    assert_eq!(body["query"], "حب");
    for (section, kind) in [("poems", "poem"), ("poets", "poet")] {
        let page = &body[section];
        assert!(
            page["data"]
                .as_array()
                .is_some_and(|results| results.len() <= 20),
            "{section}"
        );
        assert!(page["previousCursor"].is_null(), "{section}");
        assert_eq!(
            page["nextCursor"].is_string(),
            total_count(page) > 20,
            "{section}"
        );
        for result in page["data"].as_array().expect("results") {
            assert_eq!(result["type"], kind);
            assert!(result["slug"].as_str().is_some_and(|s| s.len() == 4));
            assert!(result["relevance"].as_f64().is_some());
            if section == "poems" {
                assert!(result["snippet"].as_str().is_some());
                assert!(result["poet"]["slug"].as_str().is_some());
                assert!(result["poet"]["hasAvatar"].is_boolean());
            }
        }
    }
    let exact = h
        .get("/v1/search?query=%D8%AD%D8%A8&exact=true&sections=poems")
        .await
        .json();
    assert!(exact["poets"].is_null());
    let era = h.get("/v1/eras").await.json()["data"][0]["slug"]
        .as_str()
        .expect("era")
        .to_string();
    let filtered = h
        .get(&format!(
            "/v1/search?query=%D8%AD%D8%A8&sections=poems&era={era}"
        ))
        .await
        .json();
    assert!(total_count(&filtered["poems"]) <= total_count(&body["poems"]));
    let empty = h.get("/v1/search").await.json();
    assert_eq!(empty["query"], "");
    assert!(empty["poems"]["data"].as_array().is_some());
}

#[tokio::test]
async fn the_random_poem_answers_with_a_slug_or_a_share_text() {
    let Some(h) = h().await else { return };
    let slug = h.get("/v1/poems/random").await;
    assert_eq!(slug.status, StatusCode::OK, "{}", slug.body);
    assert_eq!(
        slug.header("content-type"),
        Some("text/plain; charset=UTF-8")
    );
    assert_eq!(slug.header("cache-control"), Some("no-store"));
    assert_eq!(slug.body.len(), 4);
    let share_text = h.get("/v1/poems/random?option=shareText").await;
    assert_eq!(share_text.status, StatusCode::OK, "{}", share_text.body);
    assert!(share_text.body.chars().count() <= 280);
    assert!(share_text.body.contains('\n'));
    assert_eq!(
        h.get("/v1/poems/random?option=verses").await.status,
        StatusCode::BAD_REQUEST
    );
}

#[tokio::test]
async fn every_random_poem_is_a_named_classical_amudi_poem_with_diacritics_and_a_share_text() {
    let Some(h) = h().await else { return };
    for _ in 0..25 {
        let slug = h.get("/v1/poems/random").await;
        assert_eq!(slug.status, StatusCode::OK, "{}", slug.body);
        let breaks_a_rule: bool = h
            .flag(
                "SELECT (p.variant_of_id IS NOT NULL OR p.is_hidden OR po.is_anonymous \
             OR e.slug NOT IN ('jahili', 'islami', 'umawi', 'abbasi') OR ty.slug <> 'amudi' \
             OR p.verse_count < 4 OR m.slug = 'ghayrmaruf' OR NOT p.has_diacritics \
             OR NOT EXISTS (SELECT 1 FROM public.poem_verses pv JOIN public.verses v ON v.id = pv.verse_id \
             WHERE pv.poem_id = p.id AND v.content ~ '^[^*]*\\*[^*]*$')) AS value \
             FROM public.poems p JOIN public.poets po ON po.id = p.poet_id \
             JOIN public.eras e ON e.id = po.era_id \
             JOIN public.poem_types ty ON ty.id = p.poem_type_id \
             JOIN public.meters m ON m.id = p.meter_id WHERE p.slug = $1",
                &[slug.body.as_str()],
            )
            .await;
        assert!(!breaks_a_rule, "{} breaks a random poem rule", slug.body);
    }
}

#[tokio::test]
async fn every_json_success_carries_the_read_cache_policy_and_a_matching_conditional_is_304() {
    let Some(h) = h().await else { return };
    let first = h.get("/v1/meters").await;
    let etag = first.header("etag").expect("etag").to_string();
    assert_eq!(
        first.header("cache-control"),
        Some("private, max-age=300, stale-while-revalidate=86400")
    );
    let request = axum::http::Request::builder()
        .uri("/v1/meters")
        .header("x-api-key", crate::FULL_STATIC_API_KEY)
        .header("if-none-match", etag)
        .body(axum::body::Body::empty())
        .expect("a request");
    let response = tower::ServiceExt::oneshot(h.app.clone(), request)
        .await
        .expect("infallible");
    assert_eq!(response.status(), StatusCode::NOT_MODIFIED);
}

#[tokio::test]
async fn a_former_poem_slug_redirects_permanently_to_the_kept_poem() {
    let Some(h) = h().await else { return };
    let pair: Option<(String, String)> = h
        .pair(
            "SELECT a.slug AS first, p.slug AS second FROM public.poem_former_slugs a \
         JOIN public.poems p ON p.id = a.poem_id ORDER BY a.slug LIMIT 1",
            &[],
        )
        .await;
    let Some((former_slug, kept)) = pair else {
        return;
    };

    let moved = h.get(&format!("/v1/poems/{former_slug}")).await;
    assert_eq!(moved.status, StatusCode::MOVED_PERMANENTLY);
    let expected = format!("/v1/poems/{kept}");
    assert_eq!(moved.header("location"), Some(expected.as_str()));

    let landed = h.get(&expected).await;
    assert_eq!(landed.status, StatusCode::OK);
    assert_eq!(landed.json()["data"]["slug"], kept.as_str());

    let recased: String = former_slug
        .chars()
        .map(|c| {
            if c.is_ascii_uppercase() {
                c.to_ascii_lowercase()
            } else {
                c.to_ascii_uppercase()
            }
        })
        .collect();
    let taken: bool = h
        .flag(
            "SELECT (EXISTS (SELECT 1 FROM public.poems WHERE slug = $1) \
         OR EXISTS (SELECT 1 FROM public.poem_former_slugs WHERE slug = $1)) AS value",
            &[recased.as_str()],
        )
        .await;
    if !taken {
        assert_eq!(
            h.get(&format!("/v1/poems/{recased}")).await.status,
            StatusCode::NOT_FOUND
        );
    }
}

#[tokio::test]
async fn a_slug_that_is_neither_a_poem_nor_a_former_slug_is_still_not_found() {
    let Some(h) = h().await else { return };
    let free: Option<String> = h
        .text(
            "SELECT c AS value FROM unnest(ARRAY['Qzqz','Zqzq','Xqxq','Qxqx']) AS c \
         WHERE NOT EXISTS (SELECT 1 FROM public.poems WHERE slug = c) \
         AND NOT EXISTS (SELECT 1 FROM public.poem_former_slugs WHERE slug = c) LIMIT 1",
            &[],
        )
        .await;
    let Some(free) = free else { return };
    assert_eq!(
        h.get(&format!("/v1/poems/{free}")).await.status,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn a_hidden_poet_and_their_poems_are_not_found_or_listed() {
    let Some(h) = h().await else { return };
    let hidden: Option<(String, String)> = h
        .pair(
            "SELECT pt.slug AS first, p.slug AS second FROM public.poets pt JOIN public.poems p ON p.poet_id = pt.id \
         WHERE pt.is_hidden ORDER BY p.id LIMIT 1",
            &[],
        )
        .await;
    let Some((poet, poem)) = hidden else { return };
    assert_eq!(
        h.get(&format!("/v1/poets/{poet}")).await.status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        h.get(&format!("/v1/poems/{poem}")).await.status,
        StatusCode::NOT_FOUND
    );
    let listed = h.get(&format!("/v1/poems?poet={poet}")).await.json();
    assert_eq!(total_count(&listed), 0);
    assert_eq!(
        h.get(&format!("/v1/poems/facets?poet={poet}")).await.status,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn a_single_term_total_from_the_stats_table_equals_a_live_count_of_primaries() {
    let Some(h) = h().await else { return };
    let body = h.get("/v1/poems?theme=almutafarriqat").await.json();
    let stats_total = total_count(&body);
    let live: i64 = h
        .count(
            "SELECT count(*) AS value FROM public.poems p JOIN public.themes t ON t.id = p.theme_id \
         WHERE t.slug = 'almutafarriqat' AND p.variant_of_id IS NULL AND NOT p.is_hidden",
            &[],
        )
        .await;
    assert_eq!(i64::try_from(stats_total).unwrap_or(-2), live);
}

#[tokio::test]
async fn the_unfiltered_total_and_the_poem_count_equal_a_live_count_of_primaries() {
    let Some(h) = h().await else { return };
    let live: i64 = h
        .count(
            "SELECT count(*) AS value FROM public.poems WHERE variant_of_id IS NULL AND NOT is_hidden",
            &[],
        )
        .await;
    let listed = total_count(&h.get("/v1/poems").await.json());
    let counted = h.get("/v1/poems/count").await.json()["data"]["totalCount"].as_i64();
    assert_eq!(i64::try_from(listed).unwrap_or(-2), live);
    assert_eq!(counted, Some(live));
}

#[tokio::test]
async fn a_total_over_several_values_of_one_filter_equals_a_live_count_of_primaries() {
    let Some(h) = h().await else { return };
    for (param, list, table, column) in [
        ("poet", "/v1/poets", "public.poets", "poet_id"),
        ("era", "/v1/eras", "public.eras", "era_id"),
        ("meter", "/v1/meters", "public.meters", "meter_id"),
        ("theme", "/v1/themes", "public.themes", "theme_id"),
        ("rhyme", "/v1/rhymes", "public.rhymes", "rhyme_id"),
    ] {
        let terms = h.get(list).await.json();
        let slugs: Vec<String> = terms["data"]
            .as_array()
            .expect("terms")
            .iter()
            .take(2)
            .map(|term| term["slug"].as_str().expect("slug").to_string())
            .collect();
        assert_eq!(slugs.len(), 2, "{list}");
        let query: Vec<String> = slugs.iter().map(|slug| format!("{param}={slug}")).collect();
        let body = h
            .get(&format!("/v1/poems?{}", query.join("&")))
            .await
            .json();
        let live: i64 = h
            .count(
                &format!(
                    "SELECT count(*) AS value FROM public.poems p JOIN {table} t ON t.id = p.{column} \
             WHERE t.slug IN ($1, $2) AND p.variant_of_id IS NULL AND NOT p.is_hidden"
                ),
                &slugs.iter().map(String::as_str).collect::<Vec<_>>(),
            )
            .await;
        assert_eq!(
            i64::try_from(total_count(&body)).unwrap_or(-2),
            live,
            "{param}: {slugs:?}"
        );
    }
}

#[tokio::test]
async fn a_poem_without_a_variant_source_has_no_variant_source_field() {
    let Some(h) = h().await else { return };
    let Some(slug) = h
        .text(
            "SELECT slug AS value FROM public.poems WHERE variant_source IS NULL AND NOT is_hidden ORDER BY id LIMIT 1",
            &[],
        )
        .await
    else {
        return;
    };
    let body = h.get(&format!("/v1/poems/{slug}")).await.json();
    assert!(body["data"]["title"].is_string(), "{body}");
    assert!(body["data"].get("variantSource").is_none());
}

#[tokio::test]
async fn a_hidden_poem_is_never_listed_as_a_variant_or_a_related_poem() {
    let Some(h) = h().await else { return };
    let pairs = h
        .texts(
            "SELECT shown.slug || '|' || hidden.slug AS value FROM public.poems shown \
         JOIN public.poems hidden ON hidden.is_hidden AND hidden.id <> shown.id \
         AND (hidden.id = COALESCE(shown.variant_of_id, shown.id) \
         OR hidden.variant_of_id = COALESCE(shown.variant_of_id, shown.id)) \
         WHERE NOT shown.is_hidden \
         UNION ALL \
         SELECT shown.slug || '|' || hidden.slug FROM public.related_poems r \
         JOIN public.poems shown ON shown.id = r.poem_id AND NOT shown.is_hidden \
         JOIN public.poems hidden ON hidden.id = r.related_poem_id \
         JOIN public.poets pt ON pt.id = hidden.poet_id \
         WHERE hidden.is_hidden OR pt.is_hidden \
         LIMIT 20",
            &[],
        )
        .await;
    for pair in pairs {
        let (shown, hidden) = pair.split_once('|').expect("two slugs");
        let poem = h.get(&format!("/v1/poems/{shown}")).await.json();
        for list in ["variants", "relatedPoems"] {
            let listed = poem["data"][list].as_array().cloned().unwrap_or_default();
            assert!(
                listed.iter().all(|item| item["slug"] != hidden),
                "{shown} lists the hidden poem {hidden} in {list}"
            );
        }
    }
}

#[tokio::test]
async fn a_poem_takes_its_hidden_flag_from_its_poet_through_a_cascading_key() {
    let Some(h) = h().await else { return };
    assert!(
        h.flag(
            "SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.poems'::regclass \
         AND contype = 'f' AND confupdtype = 'c' \
         AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (poet_id, is_hidden) REFERENCES poets(id, is_hidden)%') AS value",
            &[],
        )
        .await,
        "the poem queries filter only on poems.is_hidden, so poems need the cascading key to poets(id, is_hidden)"
    );
    assert_eq!(
        h.count(
            "SELECT count(*) AS value FROM public.poems p JOIN public.poets pt ON pt.id = p.poet_id \
         WHERE p.is_hidden <> pt.is_hidden",
            &[],
        )
        .await,
        0
    );
}

#[tokio::test]
async fn a_variant_names_its_primary_poem_and_the_primary_poem_lists_it() {
    let Some(h) = h().await else { return };
    let pair: Option<(String, String)> = h
        .pair(
            "SELECT r.slug AS first, p.slug AS second FROM public.poems r JOIN public.poems p ON p.id = r.variant_of_id \
         ORDER BY r.id LIMIT 1",
            &[],
        )
        .await;
    let Some((variant_slug, primary)) = pair else {
        return;
    };
    let variant = h.get(&format!("/v1/poems/{variant_slug}")).await.json();
    assert_eq!(variant["data"]["variantOf"]["slug"], primary.as_str());
    let main = h.get(&format!("/v1/poems/{primary}")).await.json();
    assert!(main["data"].get("variantOf").is_none());
    let listed = main["data"]["variants"].as_array().expect("variants array");
    assert!(
        listed
            .iter()
            .any(|listed_variant| listed_variant["slug"] == variant_slug.as_str())
    );
    let chained: i64 = h
        .count(
            "SELECT count(*) AS value FROM public.poems r JOIN public.poems p ON p.id = r.variant_of_id \
         WHERE p.variant_of_id IS NOT NULL OR p.poet_id <> r.poet_id",
            &[],
        )
        .await;
    assert_eq!(
        chained, 0,
        "a variant must point at a primary poem of the same poet"
    );
}

#[derive(diesel::QueryableByName)]
struct Statement {
    #[diesel(sql_type = diesel::sql_types::Text)]
    statement: String,
}

#[tokio::test]
async fn a_read_that_finds_every_connection_busy_is_unavailable_not_a_database_error() {
    let Ok(url) = std::env::var("QAFIYAH_TEST_DATABASE_URL") else {
        return;
    };
    let pool = qafiyah_api::database::pool(
        &url,
        1,
        std::time::Duration::from_secs(2),
        qafiyah_api::database::corpus_setup(),
        std::time::Duration::ZERO,
    )
    .expect("a one-connection pool");
    let held = pool.get().await.expect("the one connection");
    let result = PgPoemRepository::new(pool.clone()).count().await;
    assert!(
        matches!(
            result,
            Err(qafiyah_api::database::StoreError::Unavailable(_))
        ),
        "{result:?}"
    );
    drop(held);
    assert!(PgPoemRepository::new(pool).count().await.is_ok());
}

#[tokio::test]
async fn a_read_past_the_statement_timeout_is_unavailable_not_a_database_error() {
    let Ok(url) = std::env::var("QAFIYAH_TEST_DATABASE_URL") else {
        return;
    };
    let pool = qafiyah_api::database::pool(
        &url,
        1,
        std::time::Duration::from_secs(2),
        "SET statement_timeout = '50ms'".to_string(),
        std::time::Duration::ZERO,
    )
    .expect("a one-connection pool");
    let mut conn = pool.get().await.expect("the one connection");
    let result: Result<usize, qafiyah_api::database::StoreError> =
        diesel_async::RunQueryDsl::execute(diesel::sql_query("SELECT pg_sleep(1)"), &mut conn)
            .await
            .map_err(Into::into);
    assert!(
        matches!(
            result,
            Err(qafiyah_api::database::StoreError::Unavailable(_))
        ),
        "{result:?}"
    );
}

#[tokio::test]
async fn a_planner_sensitive_list_is_never_kept_as_a_prepared_statement() {
    let Ok(url) = std::env::var("QAFIYAH_TEST_DATABASE_URL") else {
        return;
    };
    let pool = qafiyah_api::database::pool(
        &url,
        1,
        std::time::Duration::from_secs(10),
        qafiyah_api::database::corpus_setup(),
        std::time::Duration::ZERO,
    )
    .expect("a one-connection pool");
    let filters = qafiyah_api::features::poems::types::PoemFilters {
        meters: vec!["altawil".into(), "alkamil".into()],
        rhymes: vec!["meem".into(), "lam".into()],
        ..Default::default()
    };
    let poems = PgPoemRepository::new(pool.clone());
    for _ in 0..6 {
        poems.list(&filters, None, 30).await.expect("a list");
    }
    PgTaxonomyRepository::new(pool.clone())
        .list(qafiyah_api::features::taxonomies::types::Taxonomy::Meter)
        .await
        .expect("the meters");
    let mut conn = pool.get().await.expect("the one connection");
    let kept: Vec<String> = diesel_async::RunQueryDsl::load::<Statement>(
        diesel::sql_query("SELECT statement FROM pg_prepared_statements WHERE name <> ''"),
        &mut conn,
    )
    .await
    .expect("the prepared statements")
    .into_iter()
    .map(|row| row.statement)
    .collect();
    assert!(
        kept.iter().any(|sql| sql.contains("\"meter_stats\"")),
        "an ordinary query is kept: {kept:?}"
    );
    assert!(
        !kept
            .iter()
            .any(|sql| sql.starts_with("SELECT \"poems\".\"title\"")
                || sql.contains("COUNT(*) FROM \"poems\"")),
        "the list and its count are not kept: {kept:?}"
    );
}

#[tokio::test]
async fn a_pooled_connection_carries_the_statement_timeout() {
    let Some(h) = h().await else { return };
    #[derive(diesel::QueryableByName)]
    struct Setting {
        #[diesel(sql_type = diesel::sql_types::Text)]
        statement_timeout: String,
    }
    let mut conn = h.corpus.get().await.expect("a connection");
    let setting = diesel_async::RunQueryDsl::get_result::<Setting>(
        diesel::sql_query("SHOW statement_timeout"),
        &mut conn,
    )
    .await
    .expect("the setting");
    assert_eq!(setting.statement_timeout, "5s");
}

#[tokio::test]
async fn the_harness_checks_give_a_full_corpus_scan_a_minute() {
    let Some(h) = h().await else { return };
    let checks = h
        .text("SELECT current_setting('statement_timeout') AS value", &[])
        .await;
    assert_eq!(checks.as_deref(), Some("1min"));
}

#[tokio::test]
async fn the_database_plans_no_parallel_workers_on_its_one_cpu() {
    let Some(h) = h().await else { return };
    #[derive(diesel::QueryableByName)]
    struct Setting {
        #[diesel(sql_type = diesel::sql_types::Text)]
        max_parallel_workers_per_gather: String,
    }
    let mut conn = h.corpus.get().await.expect("a connection");
    let setting = diesel_async::RunQueryDsl::get_result::<Setting>(
        diesel::sql_query("SHOW max_parallel_workers_per_gather"),
        &mut conn,
    )
    .await
    .expect("the setting");
    assert_eq!(setting.max_parallel_workers_per_gather, "0");
}

#[tokio::test]
async fn the_database_logs_statements_slower_than_half_a_second() {
    let Some(h) = h().await else { return };
    #[derive(diesel::QueryableByName)]
    struct Setting {
        #[diesel(sql_type = diesel::sql_types::Text)]
        log_min_duration_statement: String,
    }
    let mut conn = h.corpus.get().await.expect("a connection");
    let setting = diesel_async::RunQueryDsl::get_result::<Setting>(
        diesel::sql_query("SHOW log_min_duration_statement"),
        &mut conn,
    )
    .await
    .expect("the setting");
    assert_eq!(setting.log_min_duration_statement, "500ms");
}

const PRIMARY_AND_NOT_HIDDEN: &str = "variant_of_id IS NULL AND NOT is_hidden";

#[expect(clippy::expect_used, reason = "a missing page is a failed test")]
async fn listed_slugs(h: &Harness, query: &str) -> Vec<String> {
    let sent = h.get(&format!("/v1/poems?{query}")).await;
    assert_eq!(sent.status, StatusCode::OK, "{query}: {}", sent.body);
    sent.json()
        .get("data")
        .and_then(Value::as_array)
        .expect("a page")
        .iter()
        .filter_map(|poem| poem.get("slug").and_then(Value::as_str).map(str::to_string))
        .collect()
}

async fn first_excluded_poem_id(h: &Harness, excluded: &str) -> Option<i64> {
    h.text(
        &format!("SELECT id::text AS value FROM public.poems WHERE {excluded} ORDER BY id LIMIT 1"),
        &[],
    )
    .await
    .and_then(|id| id.parse().ok())
}

async fn primary_slugs_after(h: &Harness, filter: &str, params: &[&str], id: i64) -> Vec<String> {
    let at = id.to_string();
    let mut values = params.to_vec();
    values.push(&at);
    h.texts(
        &format!(
            "SELECT slug AS value FROM public.poems WHERE {PRIMARY_AND_NOT_HIDDEN} {filter} \
             AND id > ${}::int ORDER BY id LIMIT 30",
            values.len()
        ),
        &values,
    )
    .await
}

#[tokio::test]
async fn a_list_page_is_the_next_thirty_primary_poems_that_are_not_hidden_in_id_order() {
    let Some(h) = h().await else { return };
    let mut starts = vec![0];
    for excluded in ["variant_of_id IS NOT NULL", "is_hidden"] {
        if let Some(id) = first_excluded_poem_id(&h, excluded).await {
            starts.push(id.saturating_sub(5));
        }
    }
    for start in starts {
        let expected = primary_slugs_after(&h, "", &[], start).await;
        assert!(!expected.is_empty(), "after {start}");
        let query = if start == 0 {
            String::new()
        } else {
            format!("cursor={}", after(start))
        };
        assert_eq!(listed_slugs(&h, &query).await, expected, "after {start}");
    }
    let altawil = "AND meter_id = (SELECT id FROM public.meters WHERE slug = $1)";
    let first = primary_slugs_after(&h, altawil, &["altawil"], 0).await;
    assert_eq!(listed_slugs(&h, "meter=altawil").await, first);
    let sent = h.get("/v1/poems?meter=altawil").await.json();
    if let Some(next) = sent["nextCursor"].as_str() {
        let last = h
            .text(
                "SELECT id::text AS value FROM public.poems WHERE slug = $1",
                &[first.last().map_or("", String::as_str)],
            )
            .await
            .and_then(|id| id.parse().ok())
            .unwrap_or_default();
        let expected = primary_slugs_after(&h, altawil, &["altawil"], last).await;
        assert!(!expected.is_empty(), "the second altawil page");
        let second = h
            .get(&format!("/v1/poems?meter=altawil&cursor={next}"))
            .await
            .json();
        let listed: Vec<String> = second["data"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|poem| poem["slug"].as_str().map(str::to_string))
            .collect();
        assert_eq!(listed, expected);
        let back = h
            .get(&format!(
                "/v1/poems?meter=altawil&cursor={}",
                second["previousCursor"].as_str().unwrap_or_default()
            ))
            .await
            .json();
        assert_eq!(back["data"], sent["data"], "prev returns the first page");
        assert!(
            back["previousCursor"].is_null(),
            "the first page has no previousCursor"
        );
    }
}

#[tokio::test]
async fn previous_and_next_poems_skip_the_poets_variants_and_hidden_poems() {
    let Some(h) = h().await else { return };
    for excluded in ["r.variant_of_id IS NOT NULL", "r.is_hidden"] {
        let Some((before, after)) = h
            .pair(
                &format!(
                    "SELECT p.slug AS first, n.slug AS second FROM public.poems r \
                     CROSS JOIN LATERAL (SELECT q.slug FROM public.poems q WHERE q.poet_id = r.poet_id \
                       AND q.id < r.id AND q.variant_of_id IS NULL AND NOT q.is_hidden \
                       ORDER BY q.id DESC LIMIT 1) p \
                     CROSS JOIN LATERAL (SELECT q.slug FROM public.poems q WHERE q.poet_id = r.poet_id \
                       AND q.id > r.id AND q.variant_of_id IS NULL AND NOT q.is_hidden \
                       ORDER BY q.id LIMIT 1) n \
                     WHERE {excluded} ORDER BY r.id LIMIT 1"
                ),
                &[],
            )
            .await
        else {
            continue;
        };
        let earlier = h.get(&format!("/v1/poems/{before}")).await.json();
        assert_eq!(
            earlier["data"]["nextPoem"]["slug"],
            after.as_str(),
            "{excluded}"
        );
        let later = h.get(&format!("/v1/poems/{after}")).await.json();
        assert_eq!(
            later["data"]["previousPoem"]["slug"],
            before.as_str(),
            "{excluded}"
        );
    }
}

const FEELING_BRANCHES: &str = "WITH RECURSIVE branch (root_id, feeling_id) AS ( \
     SELECT id, id FROM public.feelings \
     UNION ALL SELECT b.root_id, f.id FROM branch b JOIN public.feelings f ON f.parent_id = b.feeling_id) ";

const PRIMARY_NOT_HIDDEN_FEELING_VERSES: &str = "FROM branch b \
     JOIN public.feeling_verses fv ON fv.feeling_id = b.feeling_id \
     JOIN public.poems p ON p.id = fv.poem_id \
     JOIN public.poets pt ON pt.id = p.poet_id \
     WHERE p.variant_of_id IS NULL AND NOT p.is_hidden AND NOT pt.is_hidden";

#[tokio::test]
async fn the_feelings_list_holds_every_feeling_with_verses_and_every_parent_comes_first() {
    let Some(h) = h().await else { return };
    let body = h.get("/v1/feelings").await.json();
    let rows = body["data"].as_array().expect("data");
    let live = h
        .count(
            &format!(
                "{FEELING_BRANCHES}SELECT count(DISTINCT b.root_id) AS value {PRIMARY_NOT_HIDDEN_FEELING_VERSES}"
            ),
            &[],
        )
        .await;
    assert_eq!(i64::try_from(rows.len()).unwrap_or(-1), live);
    assert!(
        rows.iter()
            .filter(|r| r.get("parentSlug").is_none())
            .count()
            <= 7
    );
    let mut seen = HashSet::new();
    for row in rows {
        assert!(row["verseCount"].as_u64().is_some_and(|count| count > 0));
        if let Some(parent) = row["parentSlug"].as_str() {
            assert!(seen.contains(parent), "{parent} after its child");
        }
        seen.insert(row["slug"].as_str().expect("slug").to_string());
    }
}

#[tokio::test]
async fn a_feeling_page_lists_each_verse_of_its_branch_once_and_matches_its_count() {
    let Some(h) = h().await else { return };
    let list = h.get("/v1/feelings").await.json();
    let rows = list["data"].as_array().expect("data");
    let Some(core) = rows.first() else { return };
    let slug = core["slug"].as_str().expect("slug");
    let branch: HashSet<&str> = rows
        .iter()
        .filter(|row| {
            let mut current = Some(*row);
            while let Some(feeling) = current {
                if feeling["slug"] == slug {
                    return true;
                }
                current = feeling["parentSlug"]
                    .as_str()
                    .and_then(|parent| rows.iter().find(|r| r["slug"] == parent));
            }
            false
        })
        .filter_map(|row| row["slug"].as_str())
        .collect();
    let live = h
        .count(
            &format!(
                "{FEELING_BRANCHES}SELECT count(DISTINCT (fv.poem_id, fv.position)) AS value \
                 {PRIMARY_NOT_HIDDEN_FEELING_VERSES} AND b.root_id = (SELECT id FROM public.feelings WHERE slug = $1)"
            ),
            &[slug],
        )
        .await;
    let count = core["verseCount"].as_u64().expect("verseCount");
    assert_eq!(i64::try_from(count).unwrap_or(-1), live);
    let first = h.get(&format!("/v1/feelings/{slug}/verses")).await.json();
    assert_eq!(total_count(&first), count);
    let before_last = count.saturating_sub(1) / 30 * 30;
    let last = h
        .get(&format!(
            "/v1/feelings/{slug}/verses?cursor={}",
            after(i64::try_from(before_last).unwrap_or(0))
        ))
        .await
        .json();
    assert!(last["nextCursor"].is_null());
    if before_last > 0 {
        let prev = last["previousCursor"].as_str().expect("prev");
        let before = h
            .get(&format!("/v1/feelings/{slug}/verses?cursor={prev}"))
            .await
            .json();
        assert_eq!(before["data"].as_array().map(Vec::len), Some(30));
        assert_eq!(
            before["nextCursor"]
                .as_str()
                .and_then(pagination::decode_cursor::<i32>),
            Some(Cursor::After(i32::try_from(before_last).unwrap_or(0)))
        );
        assert_eq!(before["previousCursor"].is_null(), before_last == 30);
    }
    let expected_last = count - before_last;
    for (page, expected) in [(&first, count.min(30)), (&last, expected_last)] {
        let data = page["data"].as_array().expect("data");
        assert_eq!(u64::try_from(data.len()).unwrap_or(0), expected);
        let mut verses = HashSet::new();
        for verse in data {
            assert!(verse["parts"].as_array().is_some_and(|p| p.len() == 2));
            assert!(branch.contains(verse["feeling"]["slug"].as_str().expect("feeling")));
            assert!(verses.insert((
                verse["poem"]["slug"].to_string(),
                verse["position"].to_string()
            )));
        }
    }
}

#[tokio::test]
async fn the_word_endings_list_holds_every_one_letter_ending_most_words_first() {
    let Some(h) = h().await else { return };
    let body = h.get("/v1/word-endings").await.json();
    let rows = body["data"].as_array().expect("data");
    let live = h
        .count(
            "SELECT count(*) AS value FROM public.word_endings WHERE parent_ending IS NULL",
            &[],
        )
        .await;
    assert_eq!(i64::try_from(rows.len()).unwrap_or(-1), live);
    let counts: Vec<u64> = rows
        .iter()
        .filter_map(|row| row["wordCount"].as_u64())
        .collect();
    assert!(counts.windows(2).all(|pair| pair[0] >= pair[1]));
    assert!(rows.iter().all(|row| {
        row["ending"]
            .as_str()
            .is_some_and(|e| e.chars().count() == 1)
    }));
}

#[tokio::test]
async fn a_word_ending_page_lists_its_words_once_in_rank_order() {
    let Some(h) = h().await else { return };
    let Some(slug) = h
        .text(
            "SELECT slug AS value FROM public.word_endings \
             WHERE word_count BETWEEN 101 AND 400 ORDER BY ending LIMIT 1",
            &[],
        )
        .await
    else {
        return;
    };
    let detail = h.get(&format!("/v1/word-endings/{slug}")).await.json();
    let ending = detail["data"]["ending"]
        .as_str()
        .expect("ending")
        .to_string();
    let expected = h
        .texts(
            "SELECT word AS value FROM public.word_ending_words WHERE ending = $1 ORDER BY rank",
            &[&ending],
        )
        .await;
    let mut seen = Vec::new();
    let mut path = format!("/v1/word-endings/{slug}/words");
    let first = h.get(&path).await.json();
    assert_eq!(
        total_count(&first),
        detail["data"]["wordCount"].as_u64().expect("wordCount")
    );
    let mut page = first;
    loop {
        for item in page["data"].as_array().expect("data") {
            let word = item["word"].as_str().expect("word");
            assert!(word.ends_with(&ending), "{word} does not end with {ending}");
            seen.push(word.to_string());
        }
        let Some(next) = page["nextCursor"].as_str() else {
            break;
        };
        path = format!("/v1/word-endings/{slug}/words?cursor={next}");
        page = h.get(&path).await.json();
        let prev = page["previousCursor"].as_str().expect("prev");
        let back = h
            .get(&format!("/v1/word-endings/{slug}/words?cursor={prev}"))
            .await
            .json();
        assert_eq!(
            back["data"][0]["word"].as_str(),
            seen.get(seen.len().saturating_sub(100)).map(String::as_str)
        );
    }
    assert_eq!(seen, expected);
}

#[tokio::test]
async fn a_word_ending_names_the_endings_inside_it_and_around_it() {
    let Some(h) = h().await else { return };
    let Some(slug) = h
        .text(
            "SELECT slug AS value FROM public.word_endings \
             WHERE char_length(ending) = 2 ORDER BY word_count DESC, ending LIMIT 1",
            &[],
        )
        .await
    else {
        return;
    };
    let body = h.get(&format!("/v1/word-endings/{slug}")).await.json();
    let ending = body["data"]["ending"].as_str().expect("ending");
    let shorter = body["data"]["shorter"].as_array().expect("shorter");
    assert_eq!(shorter.len(), 1);
    assert!(
        shorter[0]["ending"]
            .as_str()
            .is_some_and(|e| ending.ends_with(e))
    );
    let longer = body["data"]["longer"].as_array().expect("longer");
    let live = h
        .count(
            "SELECT count(*) AS value FROM public.word_endings WHERE parent_ending = $1",
            &[ending],
        )
        .await;
    assert_eq!(i64::try_from(longer.len()).unwrap_or(-1), live);
    assert!(longer.iter().all(|item| {
        item["ending"]
            .as_str()
            .is_some_and(|e| e.ends_with(ending) && e.chars().count() == 3)
    }));
}

#[tokio::test]
async fn the_word_ending_slugs_cover_every_ending() {
    let Some(h) = h().await else { return };
    let body = h.get("/v1/word-endings/slugs").await.json();
    let rows = body["data"].as_array().expect("data");
    let live = h
        .count("SELECT count(*) AS value FROM public.word_endings", &[])
        .await;
    assert_eq!(i64::try_from(rows.len()).unwrap_or(-1), live);
}
