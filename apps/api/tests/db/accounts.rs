use axum::http::StatusCode;
use diesel::{ExpressionMethods, QueryDsl};
use diesel_async::RunQueryDsl;
use qafiyah_api::accounts::usage::repository::PgUsage;
use qafiyah_api::accounts::usage::service::UsageRepository;
use qafiyah_api::accounts::{api_keys, sessions, users};
use qafiyah_api::database::accounts_schema::usage_hourly;
use serde_json::json;

use crate::{FULL, INTERNAL, harness, unique_email};

fn identity(email: &str) -> users::types::Identity {
    users::types::Identity {
        provider: "google".into(),
        provider_uid: format!("uid-{email}"),
        email: email.into(),
        display_name: Some("Test User".into()),
        avatar_url: None,
    }
}

#[tokio::test]
async fn a_user_is_upserted_by_identity_and_another_provider_cannot_claim_its_email() {
    let Some(h) = harness().await else { return };
    h.isolated("upsert", |h, email| async move {
        let created = h
            .call(
                "POST",
                "/account/users",
                Some(INTERNAL),
                Some(json!({
                    "provider": "google",
                    "provider_uid": format!("uid-{email}"),
                    "email": email.to_uppercase(),
                    "display_name": "First",
                    "avatar_url": null
                })),
            )
            .await;
        assert_eq!(created.status, StatusCode::OK, "{}", created.body);
        let profile = created.json();
        assert_eq!(profile["email"], email);
        let id = profile["id"].as_i64().expect("id");
        let again = h
            .call(
                "POST",
                "/account/users",
                Some(INTERNAL),
                Some(json!({
                    "provider": "google",
                    "provider_uid": format!("uid-{email}"),
                    "email": email,
                    "display_name": null,
                    "avatar_url": "https://example.test/a.png"
                })),
            )
            .await
            .json();
        assert_eq!(again["id"], id, "the same identity is the same user");
        assert_eq!(
            again["display_name"], "First",
            "a null display name does not erase the stored one"
        );
        assert_eq!(again["avatar_url"], "https://example.test/a.png");
        let other = h
            .call(
                "POST",
                "/account/users",
                Some(INTERNAL),
                Some(json!({
                    "provider": "github",
                    "provider_uid": format!("gh-{email}"),
                    "email": email,
                    "display_name": null,
                    "avatar_url": null
                })),
            )
            .await;
        assert_eq!(
            other.status,
            StatusCode::CONFLICT,
            "a second provider never joins an account by email alone"
        );
    })
    .await;
}

#[tokio::test]
async fn sessions_are_created_resolved_and_deleted_through_the_internal_api() {
    let Some(h) = harness().await else { return };
    h.isolated("session", |h, email| async move {
        let profile = users::service::upsert(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let created = h
            .call(
                "POST",
                "/account/sessions",
                Some(INTERNAL),
                Some(json!({ "user_id": profile.id })),
            )
            .await;
        assert_eq!(created.status, StatusCode::OK, "{}", created.body);
        let id = created.json()["id"].as_str().expect("id").to_string();
        let session = json!({ "id": id });
        let resolved = h
            .call(
                "POST",
                "/account/sessions/resolve",
                Some(INTERNAL),
                Some(session.clone()),
            )
            .await;
        assert_eq!(resolved.status, StatusCode::OK);
        assert_eq!(resolved.json()["id"], profile.id);
        assert_eq!(resolved.header("cache-control"), Some("no-store"));
        assert_eq!(
            h.call(
                "POST",
                "/account/sessions/resolve",
                Some(FULL),
                Some(session.clone())
            )
            .await
            .status,
            StatusCode::UNAUTHORIZED,
            "the full key never opens the account api"
        );
        assert_eq!(
            h.call(
                "POST",
                "/account/sessions/revoke",
                Some(INTERNAL),
                Some(session.clone())
            )
            .await
            .status,
            StatusCode::NO_CONTENT
        );
        assert_eq!(
            h.call(
                "POST",
                "/account/sessions/resolve",
                Some(INTERNAL),
                Some(session)
            )
            .await
            .status,
            StatusCode::UNAUTHORIZED
        );
        let second = sessions::service::create(h.state.sessions.as_ref(), profile.id)
            .await
            .expect("a session");
        assert!(
            sessions::service::resolve(h.state.sessions.as_ref(), &second)
                .await
                .expect("query")
                .is_some()
        );
        assert_eq!(
            h.call(
                "DELETE",
                "/account/sessions",
                Some(INTERNAL),
                Some(json!({ "user_id": profile.id }))
            )
            .await
            .status,
            StatusCode::NO_CONTENT
        );
        assert!(
            sessions::service::resolve(h.state.sessions.as_ref(), &second)
                .await
                .expect("query")
                .is_none()
        );
    })
    .await;
}

#[tokio::test]
async fn an_email_finds_or_creates_one_user_whatever_its_case() {
    let Some(h) = harness().await else { return };
    h.isolated("for-email", |h, email| async move {
        let created = users::service::for_email(
            h.state.users.as_ref(),
            &format!(" {} ", email.to_uppercase()),
        )
        .await
        .expect("a user");
        let found = users::service::for_email(h.state.users.as_ref(), &email)
            .await
            .expect("the same user");
        assert_eq!(created.id, found.id);
        assert_eq!(created.email, email);
    })
    .await;
}

#[tokio::test]
async fn keys_are_capped_per_user_listed_with_their_plan_and_revocable_once() {
    let Some(h) = harness().await else { return };
    h.isolated("keys", |h, email| async move {
        let profile = users::service::upsert(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let first = h
            .call(
                "POST",
                "/account/keys",
                Some(INTERNAL),
                Some(json!({ "user_id": profile.id, "label": "one" })),
            )
            .await;
        assert_eq!(first.status, StatusCode::OK, "{}", first.body);
        let raw = first.json()["value"].as_str().expect("value").to_string();
        assert!(raw.starts_with("qaf_") && raw.len() == 36);
        assert_eq!(
            first.json()["prefix"],
            raw.get(..12).expect("a 36-char key")
        );
        assert_eq!(
            h.call(
                "POST",
                "/account/keys",
                Some(INTERNAL),
                Some(json!({ "user_id": profile.id, "label": null }))
            )
            .await
            .status,
            StatusCode::OK
        );
        let third = h
            .call(
                "POST",
                "/account/keys",
                Some(INTERNAL),
                Some(json!({ "user_id": profile.id, "label": "three" })),
            )
            .await;
        assert_eq!(third.status, StatusCode::CONFLICT);
        assert_eq!(third.json()["code"], "TOO_MANY_API_KEYS");
        let view = h
            .call(
                "GET",
                &format!("/account/users/{}/keys", profile.id),
                Some(INTERNAL),
                None,
            )
            .await
            .json();
        assert_eq!(view["plan"], "free");
        assert_eq!(view["requests"], 500);
        assert_eq!(view["burst"], 10);
        assert_eq!(view["keys"].as_array().expect("keys").len(), 2);
        let caller = api_keys::service::lookup(h.state.api_keys.as_ref(), &raw)
            .await
            .expect("lookup")
            .expect("a live key");
        assert_eq!(caller.user_id, profile.id);
        assert_eq!(
            (caller.requests, caller.burst, caller.ip_ceiling),
            (500, 10, Some(1500))
        );
        let key_id = view["keys"][0]["id"].as_i64().expect("id");
        assert_eq!(
            h.call(
                "POST",
                "/account/keys/revoke",
                Some(INTERNAL),
                Some(json!({ "user_id": profile.id, "key_id": key_id }))
            )
            .await
            .status,
            StatusCode::NO_CONTENT
        );
        let again = h
            .call(
                "POST",
                "/account/keys/revoke",
                Some(INTERNAL),
                Some(json!({ "user_id": profile.id, "key_id": key_id })),
            )
            .await;
        assert_eq!(again.status, StatusCode::NOT_FOUND);
        assert_eq!(again.json()["detail"], "API key not found");
        assert_eq!(
            h.call("GET", "/account/users/-1/keys", Some(INTERNAL), None)
                .await
                .status,
            StatusCode::NOT_FOUND
        );
    })
    .await;
}

#[tokio::test]
async fn a_real_key_is_limited_by_its_plan_and_its_usage_is_flushed() {
    let Some(h) = harness().await else { return };
    h.isolated("usage", |h, email| async move {
        let profile = users::service::upsert(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let raw =
            api_keys::service::create_for(h.state.api_keys.as_ref(), profile.id, Some("limits"))
                .await
                .expect("a key")
                .value;
        let sent = h.call("GET", "/v1/meters", Some(&raw), None).await;
        assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
        assert_eq!(sent.header("x-ratelimit-limit"), Some("500"));
        assert_eq!(sent.header("x-ratelimit-remaining"), Some("499"));
        let recorder = qafiyah_api::accounts::usage::service::UsageRecorder::default();
        let key_id = h.state.api_keys.active_for(profile.id).await.expect("keys")[0].id;
        recorder.record(key_id, 500_000);
        assert_eq!(
            recorder
                .flush(&PgUsage::new(h.accounts.clone()))
                .await
                .expect("flush"),
            1
        );
        recorder.record(key_id, 500_000);
        recorder.record(key_id, 500_000);
        assert_eq!(
            recorder
                .flush(&PgUsage::new(h.accounts.clone()))
                .await
                .expect("flush"),
            1
        );
        let mut conn = h.accounts.get().await.expect("an accounts connection");
        let used: i32 = usage_hourly::table
            .filter(usage_hourly::api_key_id.eq(key_id))
            .select(usage_hourly::requests)
            .first(&mut conn)
            .await
            .expect("a row");
        assert_eq!(used, 3, "a later flush adds to the same hour");
    })
    .await;
}

#[tokio::test]
async fn usage_that_cannot_be_stored_as_counted_is_refused_and_writes_nothing() {
    let Some(h) = harness().await else { return };
    h.isolated("usage-range", |h, email| async move {
        let profile = users::service::upsert(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        api_keys::service::create_for(h.state.api_keys.as_ref(), profile.id, None)
            .await
            .expect("a key");
        let key_id = h.state.api_keys.active_for(profile.id).await.expect("keys")[0].id;
        let usage = PgUsage::new(h.accounts.clone());
        assert!(
            usage.add(&[(key_id, i64::MAX, 1)]).await.is_err(),
            "an hour past the calendar"
        );
        assert!(
            usage.add(&[(key_id, 500_000, u32::MAX)]).await.is_err(),
            "a count past the column's range"
        );
        let mut conn = h.accounts.get().await.expect("an accounts connection");
        let rows: i64 = usage_hourly::table
            .filter(usage_hourly::api_key_id.eq(key_id))
            .count()
            .get_result(&mut conn)
            .await
            .expect("a count");
        assert_eq!(rows, 0);
    })
    .await;
}

#[tokio::test]
async fn the_same_provider_identity_with_a_new_email_keeps_its_account_and_keys() {
    let Some(h) = harness().await else { return };
    let first = unique_email("email-change");
    let second = unique_email("email-change-next");
    let third = unique_email("email-change-taken");
    let uid = format!("uid-{first}");

    let mut identity = users::types::Identity {
        provider: "google".into(),
        provider_uid: uid,
        email: first.clone(),
        display_name: Some("Test User".into()),
        avatar_url: None,
    };

    let original = users::service::upsert(h.state.users.as_ref(), &identity)
        .await
        .expect("a user");
    let created =
        api_keys::service::create_for(h.state.api_keys.as_ref(), original.id, Some("kept"))
            .await
            .expect("a key");

    identity.email = second.clone();
    let relinked = users::service::upsert(h.state.users.as_ref(), &identity)
        .await
        .expect("relinked");
    assert_eq!(relinked.id, original.id, "the identity keeps its account");
    assert_eq!(relinked.email, second, "the email follows the identity");

    let listed = h
        .state
        .api_keys
        .active_for(original.id)
        .await
        .expect("keys");
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].prefix, created.prefix, "the key stays attached");

    users::service::upsert(
        h.state.users.as_ref(),
        &users::types::Identity {
            provider: "github".into(),
            provider_uid: "gh-other".into(),
            email: third.clone(),
            display_name: None,
            avatar_url: None,
        },
    )
    .await
    .expect("a second account");

    identity.email = third.clone();
    assert!(
        matches!(
            users::service::upsert(h.state.users.as_ref(), &identity).await,
            Err(users::types::UpsertError::EmailTaken)
        ),
        "an email owned by another account is refused"
    );

    for email in [&first, &second, &third] {
        h.delete_user(email).await;
    }
}

#[tokio::test]
async fn creating_a_key_for_an_unknown_user_is_a_not_found() {
    let Some(h) = harness().await else { return };
    let sent = h
        .call(
            "POST",
            "/account/keys",
            Some(INTERNAL),
            Some(json!({ "user_id": -1, "label": null })),
        )
        .await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND, "{}", sent.body);
    assert_eq!(sent.json()["detail"], "User not found");
}

#[tokio::test]
async fn the_issue_key_command_normalizes_the_email_issues_working_keys_and_stops_at_the_cap() {
    let Some(h) = harness().await else { return };
    let url = std::env::var("QAFIYAH_TEST_DATABASE_URL_ACCOUNTS").expect("the accounts URL");
    h.isolated("issue-key", |h, email| async move {
        let run = |label: &str| {
            std::process::Command::new(env!("CARGO_BIN_EXE_issue-key"))
                .arg(format!("  {}  ", email.to_uppercase()))
                .arg(label)
                .env("DATABASE_URL_ACCOUNTS", &url)
                .output()
                .expect("the command runs")
        };
        let first = run("one");
        assert!(first.status.success(), "{first:?}");
        let printed = String::from_utf8(first.stdout).expect("UTF-8 output");
        assert!(
            printed.contains(&format!("user:   {email} (id ")),
            "{printed}"
        );
        let raw = printed
            .lines()
            .find_map(|line| line.strip_prefix("key:    "))
            .expect("the printed key")
            .to_string();
        assert!(api_keys::service::is_well_formed(&raw));
        let caller = api_keys::service::lookup(h.state.api_keys.as_ref(), &raw)
            .await
            .expect("a lookup");
        assert!(caller.is_some(), "the issued key authenticates");

        assert!(run("two").status.success());
        let third = run("three");
        assert_eq!(third.status.code(), Some(1));
        assert!(
            String::from_utf8_lossy(&third.stderr).contains("revoke one first"),
            "{third:?}"
        );
    })
    .await;
}

#[tokio::test]
async fn one_user_cannot_see_revoke_or_end_the_keys_and_sessions_of_another() {
    let Some(h) = harness().await else { return };
    h.isolated("owner", |h, owner_email| async move {
        h.clone()
            .isolated("other", |h, other_email| async move {
                let owner = users::service::upsert(h.state.users.as_ref(), &identity(&owner_email))
                    .await
                    .expect("the owner");
                let other = users::service::upsert(h.state.users.as_ref(), &identity(&other_email))
                    .await
                    .expect("the other user");
                let created = h
                    .call(
                        "POST",
                        "/account/keys",
                        Some(INTERNAL),
                        Some(json!({ "user_id": owner.id, "label": "owner" })),
                    )
                    .await;
                assert_eq!(created.status, StatusCode::OK, "{}", created.body);
                let raw = created.json()["value"].as_str().expect("value").to_string();
                let owner_keys = h
                    .call(
                        "GET",
                        &format!("/account/users/{}/keys", owner.id),
                        Some(INTERNAL),
                        None,
                    )
                    .await
                    .json();
                let key_id = owner_keys["keys"][0]["id"].as_i64().expect("id");
                let other_keys = h
                    .call(
                        "GET",
                        &format!("/account/users/{}/keys", other.id),
                        Some(INTERNAL),
                        None,
                    )
                    .await
                    .json();
                assert_eq!(other_keys["keys"], json!([]));
                let stolen = h
                    .call(
                        "POST",
                        "/account/keys/revoke",
                        Some(INTERNAL),
                        Some(json!({ "user_id": other.id, "key_id": key_id })),
                    )
                    .await;
                assert_eq!(stolen.status, StatusCode::NOT_FOUND);
                assert_eq!(stolen.json()["detail"], "API key not found");
                let caller = api_keys::service::lookup(h.state.api_keys.as_ref(), &raw)
                    .await
                    .expect("lookup")
                    .expect("the owner's key is still live");
                assert_eq!(caller.user_id, owner.id);
                let session = sessions::service::create(h.state.sessions.as_ref(), owner.id)
                    .await
                    .expect("a session");
                assert_eq!(
                    h.call(
                        "DELETE",
                        "/account/sessions",
                        Some(INTERNAL),
                        Some(json!({ "user_id": other.id }))
                    )
                    .await
                    .status,
                    StatusCode::NO_CONTENT
                );
                let resolved = sessions::service::resolve(h.state.sessions.as_ref(), &session)
                    .await
                    .expect("resolve")
                    .expect("the owner's session is still live");
                assert_eq!(resolved.id, owner.id);
            })
            .await;
    })
    .await;
}

#[tokio::test]
async fn parallel_key_creations_for_one_user_never_pass_the_cap() {
    let Some(h) = harness().await else { return };
    h.isolated("parallel-keys", |h, email| async move {
        let profile = users::service::upsert(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let attempts: Vec<_> = (0..10)
            .map(|n| {
                let h = h.clone();
                tokio::spawn(async move {
                    h.call(
                        "POST",
                        "/account/keys",
                        Some(INTERNAL),
                        Some(json!({ "user_id": profile.id, "label": format!("key {n}") })),
                    )
                    .await
                    .status
                })
            })
            .collect();
        let mut statuses = Vec::new();
        for attempt in attempts {
            statuses.push(attempt.await.expect("an attempt"));
        }
        let created = statuses.iter().filter(|s| **s == StatusCode::OK).count();
        let refused = statuses
            .iter()
            .filter(|s| **s == StatusCode::CONFLICT)
            .count();
        assert_eq!((created, refused), (2, 8), "{statuses:?}");
        let view = h
            .call(
                "GET",
                &format!("/account/users/{}/keys", profile.id),
                Some(INTERNAL),
                None,
            )
            .await
            .json();
        assert_eq!(view["keys"].as_array().expect("keys").len(), 2);
    })
    .await;
}

#[tokio::test]
async fn an_accounts_connection_carries_the_statement_and_lock_timeouts() {
    let Some(h) = harness().await else { return };
    let mut conn = h.accounts.get().await.expect("an accounts connection");
    let settings = diesel::sql_query(
        "SELECT current_setting('statement_timeout') || ' ' || current_setting('lock_timeout') AS value",
    )
    .get_result::<crate::TextRow>(&mut conn)
    .await
    .expect("the settings");
    assert_eq!(
        settings.value,
        format!(
            "{}s {}s",
            qafiyah_api::database::PG_STATEMENT_TIMEOUT_SECONDS,
            qafiyah_api::database::PG_LOCK_TIMEOUT_SECONDS
        )
    );
}
