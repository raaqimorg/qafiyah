use axum::http::StatusCode;

use crate::http::pagination;
use crate::http::pagination::Cursor;
use crate::search::types::SEARCH_RESULT_WINDOW;
use crate::test_support::{Asked, FakeSearch, app_with, request, send};

#[tokio::test]
async fn a_cursor_no_page_gave_out_is_refused_before_any_backend_call() {
    let index = FakeSearch::empty();
    let poems = pagination::encode_cursor(Cursor::After(1264));
    let past_window = pagination::encode_offset_cursor(SEARCH_RESULT_WINDOW);
    for path in [
        "/v1/poems?page=0".to_string(),
        "/v1/poems?cursor=0".to_string(),
        "/v1/poems/slugs?cursor=".to_string(),
        format!("/v1/poems?cursor={past_window}"),
        format!("/v1/poets?cursor={poems}"),
        format!("/v1/poets/slugs?cursor={past_window}"),
        format!("/v1/search?poemsCursor={past_window}"),
        format!("/v1/search?poetsCursor={poems}"),
    ] {
        let sent = send(app_with(&index), request("GET", &path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
    }
    assert!(index.asked().is_empty());
}

#[tokio::test]
async fn search_refuses_a_poem_only_filter_when_poets_are_requested() {
    let index = FakeSearch::empty();
    for (path, name) in [
        ("/v1/search?types=poets&meter=altawil", "meter"),
        ("/v1/search?rhyme=meem", "rhyme"),
        ("/v1/search?types=poems&types=poets&theme=alnasib", "theme"),
        ("/v1/search?types=poets&poemType=hurr", "poemType"),
    ] {
        let sent = send(app_with(&index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
        assert_eq!(
            sent.json()["detail"],
            format!("Invalid query parameter `{name}`: filters poems only, send `types=poems`"),
            "{path}"
        );
    }
    let ok = send(
        app_with(&index),
        request("GET", "/v1/search?types=poems&meter=altawil"),
    )
    .await;
    assert_eq!(ok.status, StatusCode::OK);
}

#[tokio::test]
async fn a_poem_type_filter_reaches_the_search_as_its_slugs() {
    let index = FakeSearch::empty();
    let sent = send(
        app_with(&index),
        request("GET", "/v1/search?types=poems&poemType=hurr"),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    let asked = index.asked();
    let [Asked::Poems(params)] = asked.as_slice() else {
        panic!("one poems search: {asked:?}");
    };
    assert_eq!(params.filters.poem_types, vec!["hurr".to_string()]);
}

#[tokio::test]
async fn the_old_filter_names_still_reach_the_search() {
    let index = FakeSearch::empty();
    let sent = send(
        app_with(&index),
        request(
            "GET",
            "/v1/search?types=poems&poetSlugs=PAKT&eraSlugs=jahili&meterSlugs=altawil&rhymeSlugs=meem&themeSlugs=alhikma&poemTypeSlugs=amudi&collectionSlugs=almuallaqat",
        ),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let asked = index.asked();
    let [Asked::Poems(params)] = asked.as_slice() else {
        panic!("one poems search: {asked:?}");
    };
    assert_eq!(params.filters.poets, vec!["PAKT".to_string()]);
    assert_eq!(params.filters.eras, vec!["jahili".to_string()]);
    assert_eq!(params.filters.meters, vec!["altawil".to_string()]);
    assert_eq!(params.filters.rhymes, vec!["meem".to_string()]);
    assert_eq!(params.filters.themes, vec!["alhikma".to_string()]);
    assert_eq!(params.filters.poem_types, vec!["amudi".to_string()]);
    assert_eq!(params.filters.collections, vec!["almuallaqat".to_string()]);
}

#[tokio::test]
async fn a_whitespace_only_query_is_empty_on_search_and_the_poets_list_alike() {
    let index = FakeSearch::empty();
    let search = send(
        app_with(&index),
        request("GET", "/v1/search?q=%20%20&types=poems"),
    )
    .await;
    assert_eq!(search.status, StatusCode::OK);
    assert_eq!(search.json()["q"], "");
    let poets = send(app_with(&index), request("GET", "/v1/poets?query=%20%20")).await;
    assert_eq!(poets.status, StatusCode::OK);
    let asked = index.asked();
    let [Asked::Poems(poems), Asked::PoetList(list)] = asked.as_slice() else {
        panic!("a poems search and a poets list: {asked:?}");
    };
    assert_eq!(poems.q, "", "a trimmed empty query browses");
    assert_eq!(list.query, "", "a trimmed empty query browses");
}

#[tokio::test]
async fn unknown_parameters_and_bracket_forms_are_refused_by_name() {
    let index = FakeSearch::empty();
    for (path, name) in [
        ("/v1/search?foo=bar&types=poems", "foo"),
        ("/v1/search?types[]=poems", "types[]"),
        ("/v1/search?era[0]=jahili", "era[0]"),
    ] {
        let sent = send(app_with(&index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
        let detail = sent.json()["detail"]
            .as_str()
            .expect("a detail")
            .to_string();
        let expected = format!(
            "Invalid query parameter `{name}`: unknown field `{name}`, expected one of `q`, `types`"
        );
        assert!(detail.starts_with(&expected), "{path}: {detail}");
    }
    assert!(index.asked().is_empty());
}

#[tokio::test]
async fn injection_shaped_text_and_broken_escapes_are_searched_as_text() {
    let index = FakeSearch::empty();
    for path in [
        "/v1/search?q=%27%20OR%201%3D1%20--&types=poems",
        "/v1/search?q=%ZZ&types=poems",
    ] {
        let sent = send(app_with(&index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::OK, "{path}: {}", sent.body);
    }
    let echoed = send(
        app_with(&index),
        request("GET", "/v1/search?q=%ZZ&types=poems"),
    )
    .await;
    assert_eq!(echoed.json()["q"], "%ZZ");
}

#[tokio::test]
async fn the_poets_section_ignores_poet_slugs_and_repeated_types_are_harmless() {
    let index = FakeSearch::empty();
    for path in [
        "/v1/search?types=poets&poet=PAKT",
        "/v1/search?types=poems&types=poems&types=poems",
    ] {
        let sent = send(app_with(&index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::OK, "{path}: {}", sent.body);
    }
}

#[tokio::test]
async fn the_poems_list_refuses_what_it_does_not_read_and_names_it() {
    let index = FakeSearch::empty();
    let poems = "expected one of `cursor`, `poet`, `era`, `theme`, `meter`, `rhyme`, `collection`, `locale`";
    let cursor = "must be the `nextCursor` or `previousCursor` value of a page of this list";
    for (path, detail) in [
        (
            "/v1/poems?page=2",
            format!("Invalid query parameter `page`: unknown field `page`, {poems}"),
        ),
        (
            "/v1/poems?era=",
            "Invalid query parameter `era[0]`: must be a lowercase slug of letters and hyphens, at most 64 characters".to_string(),
        ),
        (
            "/v1/poems?cursor=2",
            format!("Invalid query parameter `cursor`: {cursor}"),
        ),
        (
            "/v1/poets?cursor=eyJhZnRlciI6MX0",
            format!("Invalid query parameter `cursor`: {cursor}"),
        ),
        (
            "/v1/poets?query=x&cursor=eyJhZnRlciI6eyJwb2VtQ291bnQiOjcsIm5hbWVTb3J0IjoibiIsImlkIjozfX0",
            format!("Invalid query parameter `cursor`: {cursor}"),
        ),
        (
            "/v1/poets?cursor=eyJhZnRlciI6eyJzY29yZSI6Mi4wLCJwb2VtQ291bnQiOjcsIm5hbWVTb3J0IjoibiIsImlkIjozfX0",
            format!("Invalid query parameter `cursor`: {cursor}"),
        ),
        (
            "/v1/search?poemsCursor=eyJhZnRlciI6MX0",
            format!("Invalid query parameter `poemsCursor`: {cursor}"),
        ),
        (
            "/v1/search?poetsCursor=eyJvZmZzZXQiOjk5ODF9",
            format!("Invalid query parameter `poetsCursor`: {cursor}"),
        ),
        (
            &format!("/v1/poems/slugs?cursor={}", "A".repeat(513)),
            format!("Invalid query parameter `cursor`: {cursor}"),
        ),
        (
            "/v1/poems/slugs?pages=2",
            "Invalid query parameter `pages`: unknown field `pages`, expected `cursor`".to_string(),
        ),
    ] {
        let sent = send(app_with(&index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
        assert_eq!(sent.json()["detail"], detail, "{path}");
    }
    assert!(index.asked().is_empty());
}

#[tokio::test]
async fn empty_pairs_in_a_query_string_are_nothing_but_an_empty_value_is_still_a_value() {
    let index = FakeSearch::empty();
    for path in ["/v1/poets?", "/v1/poets?&era=abbasi&"] {
        let sent = send(app_with(&index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::OK, "{path}: {}", sent.body);
    }
    let empty = send(app_with(&index), request("GET", "/v1/poets?cursor=")).await;
    assert_eq!(empty.status, StatusCode::BAD_REQUEST);
    assert_eq!(
        empty.json()["detail"],
        "Invalid query parameter `cursor`: must be the `nextCursor` or `previousCursor` value of a page of this list"
    );
}

#[tokio::test]
async fn operations_without_text_refuse_a_locale() {
    let index = FakeSearch::empty();
    for path in [
        "/v1/poems/count?locale=en",
        "/v1/poems/slugs?locale=en",
        "/v1/poets/slugs?locale=en",
        "/v1/word-endings/slugs?locale=en",
    ] {
        let sent = send(app_with(&index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
    }
}

#[tokio::test]
async fn an_operation_that_takes_only_a_locale_refuses_anything_else() {
    let index = FakeSearch::empty();
    for path in [
        "/v1/eras?cursor=x",
        "/v1/meters?x=1",
        "/v1/rhymes?x=1",
        "/v1/themes?x=1",
        "/v1/collections?x=1",
        "/v1/poem-types?x=1",
        "/v1/eras/jahili?x=1",
        "/v1/meters/altawil?x=1",
        "/v1/rhymes/meem?x=1",
        "/v1/themes/alhikma?x=1",
        "/v1/collections/almuallaqat?x=1",
        "/v1/poem-types/amudi?x=1",
        "/v1/poems/gnNg?x=1",
        "/v1/poets/PAKT?x=1",
    ] {
        let sent = send(app_with(&index), request("GET", path)).await;
        assert_eq!(sent.status, StatusCode::BAD_REQUEST, "{path}");
        let name = path
            .split_once('?')
            .expect("a query")
            .1
            .split('=')
            .next()
            .expect("a name");
        assert_eq!(
            sent.json()["detail"],
            format!("Invalid query parameter `{name}`: unknown field `{name}`, expected `locale`"),
            "{path}"
        );
    }
    assert!(index.asked().is_empty());
}
