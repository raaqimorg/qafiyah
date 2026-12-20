use axum::http::StatusCode;

use crate::features::poets::types::PoetCursorKey;
use crate::http::pagination::{self, Cursor};
use crate::test_support::{Asked, FakeSearchIndex, app_with, request, send_request};

#[tokio::test]
async fn a_search_asks_both_sections_concurrently_and_returns_two_responses() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let sent = send_request(
        app_with(&search_index),
        request(
            "GET",
            "/v1/search?query=%D8%AD%D8%A8&poemsCursor=eyJvZmZzZXQiOjIwfQ",
        ),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let body = sent.json();
    assert_eq!(body["query"], "حب");
    assert_eq!(body["poems"]["data"][0]["type"], "poem");
    assert_eq!(body["poems"]["data"][0]["title"], "T");
    assert_eq!(body["poems"]["data"][0]["snippet"], "a*<mark>b</mark>");
    assert_eq!(body["poems"]["data"][0]["poet"]["hasAvatar"], false);
    assert_eq!(body["poems"]["totalCount"], 1);
    assert!(body["poems"]["nextCursor"].is_null());
    assert_eq!(body["poems"]["previousCursor"], "eyJvZmZzZXQiOjB9");
    assert!(body["poets"]["previousCursor"].is_null());
    assert_eq!(body["poets"]["data"][0]["type"], "poet");
    assert_eq!(body["poets"]["data"][0]["name"], "N");
    let asked = search_index.asked();
    let poems = asked.iter().find_map(|asked| match asked {
        Asked::Poems(params) => Some(params),
        Asked::Poets(_) | Asked::PoetList(_) => None,
    });
    assert_eq!(poems.map(|params| params.offset), Some(20));
    assert!(asked.iter().any(|asked| matches!(asked, Asked::Poets(_))));
}

#[tokio::test]
async fn a_sections_filter_skips_the_other_section_entirely() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/v1/search?query=x&sections=poets"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    let body = sent.json();
    assert!(body["poems"].is_null());
    assert!(body["poets"].is_object());
    assert!(matches!(search_index.asked().as_slice(), [Asked::Poets(_)]));
}

#[tokio::test]
async fn the_poets_list_asks_for_one_era_and_a_page_and_counts_them_all() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/v1/poets?era=abbasi"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let body = sent.json();
    assert_eq!(body["data"][0]["poemCount"], 7);
    assert_eq!(body["totalCount"], 1);
    assert!(body["nextCursor"].is_null() && body["previousCursor"].is_null());
    let asked = search_index.asked();
    let [Asked::PoetList(params)] = asked.as_slice() else {
        panic!("one poets list: {asked:?}");
    };
    assert_eq!(params.eras, vec!["abbasi".to_string()]);
    assert_eq!(params.page_size, 30);
    assert!(params.cursor.is_none());
}

#[tokio::test]
async fn the_poets_list_asks_for_every_era_that_the_era_filter_repeats() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/v1/poets?era=abbasi&era=jahili"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let asked = search_index.asked();
    let [Asked::PoetList(params)] = asked.as_slice() else {
        panic!("one poets list: {asked:?}");
    };
    assert_eq!(
        params.eras,
        vec!["abbasi".to_string(), "jahili".to_string()]
    );
}

#[tokio::test]
async fn a_poets_list_cursor_continues_after_its_poet() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let sent = send_request(
        app_with(&search_index),
        request(
            "GET",
            "/v1/poets?cursor=eyJhZnRlciI6eyJwb2VtQ291bnQiOjcsIm5hbWVTb3J0IjoibiIsImlkIjozfX0",
        ),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let body = sent.json();
    assert!(body["nextCursor"].is_null());
    let previous = body["previousCursor"].as_str().expect("a previous cursor");
    assert_eq!(
        pagination::decode_cursor::<PoetCursorKey>(previous),
        Some(Cursor::Before(PoetCursorKey {
            score: None,
            poem_count: 7,
            name_sort: "n".into(),
            id: 3,
        }))
    );
    let asked = search_index.asked();
    let [Asked::PoetList(params)] = asked.as_slice() else {
        panic!("one poets list: {asked:?}");
    };
    assert_eq!(
        params.cursor,
        Some(Cursor::After(PoetCursorKey {
            score: None,
            poem_count: 7,
            name_sort: "n".into(),
            id: 3,
        }))
    );
}

#[tokio::test]
async fn a_search_response_is_cacheable_json_with_an_etag() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/v1/search?query=x"),
    )
    .await;
    assert!(sent.header("etag").is_some());
    assert_eq!(sent.header("content-type"), Some("application/json"));
}

fn pdf_query() -> String {
    let pasted = " \u{FECB}\u{FEE8}\u{FE98}\u{FEAE}\u{FE93}  \u{FE91}\u{FEE6} \u{FEB7}\u{FEAA}\u{FE8D}\u{FEA9} ";
    form_urlencoded::byte_serialize(pasted.as_bytes()).collect()
}

#[tokio::test]
async fn a_search_query_reaches_the_search_normalized_and_is_echoed_that_way() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let path = format!("/v1/search?sections=poets&query={}", pdf_query());
    let sent = send_request(app_with(&search_index), request("GET", &path)).await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    assert_eq!(sent.json()["query"], "عنترة بن شداد");
    let asked = search_index.asked();
    let [Asked::Poets(params)] = asked.as_slice() else {
        panic!("one poets search: {asked:?}");
    };
    assert_eq!(params.query, "عنترة بن شداد");
}

#[tokio::test]
async fn the_poets_list_normalizes_its_query_the_same_way() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let path = format!("/v1/poets?query={}", pdf_query());
    let sent = send_request(app_with(&search_index), request("GET", &path)).await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let asked = search_index.asked();
    let [Asked::PoetList(params)] = asked.as_slice() else {
        panic!("one poets list: {asked:?}");
    };
    assert_eq!(params.query, "عنترة بن شداد");
}

#[tokio::test]
async fn the_length_limit_counts_the_query_as_sent() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let ligatures: String =
        form_urlencoded::byte_serialize("\u{FDFA}\u{FDFA}\u{FDFA}".as_bytes()).collect();
    let sent = send_request(
        app_with(&search_index),
        request("GET", &format!("/v1/search?query={ligatures}")),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
}

#[tokio::test]
async fn the_poets_section_keeps_its_cursor_era_and_exact_flag() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let sent = send_request(
        app_with(&search_index),
        request(
            "GET",
            "/v1/search?query=x&sections=poets&poetsCursor=eyJvZmZzZXQiOjQwfQ&era=abbasi&exact=true",
        ),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let asked = search_index.asked();
    let [Asked::Poets(params)] = asked.as_slice() else {
        panic!("one poets search: {asked:?}");
    };
    assert_eq!(params.offset, 40);
    assert_eq!(params.page_size, 20);
    assert!(params.is_exact);
    assert_eq!(params.eras, vec!["abbasi".to_string()]);
}

#[tokio::test]
async fn an_exact_flag_that_is_not_true_or_false_is_refused() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    for exact in ["", "yes", "1"] {
        let sent = send_request(
            app_with(&search_index),
            request("GET", &format!("/v1/search?query=x&exact={exact}")),
        )
        .await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "exact={exact}");
        assert_eq!(sent.json()["code"], "BAD_REQUEST", "exact={exact}");
    }
    assert!(search_index.asked().is_empty());
}

#[tokio::test]
async fn a_search_without_the_exact_flag_is_not_exact() {
    let search_index = FakeSearchIndex::one_poem_and_one_poet();
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/v1/search?query=x&sections=poets&exact=false"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let sent = send_request(
        app_with(&search_index),
        request("GET", "/v1/search?query=x&sections=poets"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let asked = search_index.asked();
    let [Asked::Poets(with_false), Asked::Poets(without)] = asked.as_slice() else {
        panic!("two poets searches: {asked:?}");
    };
    assert!(!with_false.is_exact);
    assert!(!without.is_exact);
}
