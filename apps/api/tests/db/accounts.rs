use axum::http::StatusCode;
use diesel::{ExpressionMethods, QueryDsl};
use diesel_async::RunQueryDsl;
use qafiyah_api::database::accounts_schema::usage_hourly;
use qafiyah_api::features::accounts::usage::repository::{
    PgUsageRepository, UsageCount, UsageRepository,
};
use qafiyah_api::features::accounts::{api_keys, sessions, users};
use serde_json::json;

use crate::{FULL_STATIC_API_KEY, INTERNAL_STATIC_API_KEY, harness, unique_email};

fn identity(email: &str) -> users::types::Identity {
    users::types::Identity {
        provider: "google".into(),
        provider_user_id: format!("uid-{email}"),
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
                Some(INTERNAL_STATIC_API_KEY),
                Some(json!({
                    "provider": "google",
                    "providerUserId": format!("uid-{email}"),
                    "email": email.to_uppercase(),
                    "displayName": "First",
                    "avatarUrl": null
                })),
            )
            .await;
        assert_eq!(created.status, StatusCode::OK, "{}", created.body);
        let user = created.json();
        assert_eq!(user["email"], email);
        let id = user["id"].as_i64().expect("id");
        let again = h
            .call(
                "POST",
                "/account/users",
                Some(INTERNAL_STATIC_API_KEY),
                Some(json!({
                    "provider": "google",
                    "providerUserId": format!("uid-{email}"),
                    "email": email,
                    "displayName": null,
                    "avatarUrl": "https://example.test/a.png"
                })),
            )
            .await
            .json();
        assert_eq!(again["id"], id, "the same identity is the same user");
        assert_eq!(
            again["displayName"], "First",
            "a null display name does not erase the stored one"
        );
        assert_eq!(again["avatarUrl"], "https://example.test/a.png");
        let other = h
            .call(
                "POST",
                "/account/users",
                Some(INTERNAL_STATIC_API_KEY),
                Some(json!({
                    "provider": "github",
                    "providerUserId": format!("gh-{email}"),
                    "email": email,
                    "displayName": null,
                    "avatarUrl": null
                })),
            )
            .await;
        assert_eq!(
            other.status,
            StatusCode::CONFLICT,
            "a second provider never joins a user by email alone"
        );
    })
    .await;
}

#[tokio::test]
async fn sessions_are_created_resolved_and_deleted_through_the_internal_api() {
    let Some(h) = harness().await else { return };
    h.isolated("session", |h, email| async move {
        let user = users::service::upsert_user(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let created = h
            .call(
                "POST",
                "/account/sessions",
                Some(INTERNAL_STATIC_API_KEY),
                Some(json!({ "userId": user.id })),
            )
            .await;
        assert_eq!(created.status, StatusCode::OK, "{}", created.body);
        let id = created.json()["id"].as_str().expect("id").to_string();
        let session = json!({ "id": id });
        let resolved = h
            .call(
                "POST",
                "/account/sessions/resolve",
                Some(INTERNAL_STATIC_API_KEY),
                Some(session.clone()),
            )
            .await;
        assert_eq!(resolved.status, StatusCode::OK);
        assert_eq!(resolved.json()["id"], user.id);
        assert_eq!(resolved.header("cache-control"), Some("no-store"));
        assert_eq!(
            h.call(
                "POST",
                "/account/sessions/resolve",
                Some(FULL_STATIC_API_KEY),
                Some(session.clone())
            )
            .await
            .status,
            StatusCode::UNAUTHORIZED,
            "the full static API key never opens the account API"
        );
        assert_eq!(
            h.call(
                "POST",
                "/account/sessions/revoke",
                Some(INTERNAL_STATIC_API_KEY),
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
                Some(INTERNAL_STATIC_API_KEY),
                Some(session)
            )
            .await
            .status,
            StatusCode::UNAUTHORIZED
        );
        let second = sessions::service::create_session(h.state.sessions.as_ref(), user.id)
            .await
            .expect("a session");
        assert!(
            sessions::service::find_user_by_session(h.state.sessions.as_ref(), &second)
                .await
                .expect("query")
                .is_some()
        );
        assert_eq!(
            h.call(
                "DELETE",
                "/account/sessions",
                Some(INTERNAL_STATIC_API_KEY),
                Some(json!({ "userId": user.id }))
            )
            .await
            .status,
            StatusCode::NO_CONTENT
        );
        assert!(
            sessions::service::find_user_by_session(h.state.sessions.as_ref(), &second)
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
        let created = users::service::upsert_user_by_email(
            h.state.users.as_ref(),
            &format!(" {} ", email.to_uppercase()),
        )
        .await
        .expect("a user");
        let found = users::service::upsert_user_by_email(h.state.users.as_ref(), &email)
            .await
            .expect("the same user");
        assert_eq!(created.id, found.id);
        assert_eq!(created.email, email);
    })
    .await;
}

#[tokio::test]
async fn api_keys_are_capped_per_user_listed_with_their_plan_and_revocable_once() {
    let Some(h) = harness().await else { return };
    h.isolated("api-keys", |h, email| async move {
        let user = users::service::upsert_user(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let first = h
            .call(
                "POST",
                "/account/api-keys",
                Some(INTERNAL_STATIC_API_KEY),
                Some(json!({ "userId": user.id, "label": "one" })),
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
                "/account/api-keys",
                Some(INTERNAL_STATIC_API_KEY),
                Some(json!({ "userId": user.id, "label": null }))
            )
            .await
            .status,
            StatusCode::OK
        );
        let third = h
            .call(
                "POST",
                "/account/api-keys",
                Some(INTERNAL_STATIC_API_KEY),
                Some(json!({ "userId": user.id, "label": "three" })),
            )
            .await;
        assert_eq!(third.status, StatusCode::CONFLICT);
        assert_eq!(third.json()["code"], "TOO_MANY_API_KEYS");
        let summary = h
            .call(
                "GET",
                &format!("/account/users/{}/api-keys", user.id),
                Some(INTERNAL_STATIC_API_KEY),
                None,
            )
            .await
            .json();
        assert_eq!(summary["plan"], "free");
        assert_eq!(summary["hourlyRequestLimit"], 500);
        assert_eq!(summary["perSecondRequestLimit"], 10);
        assert_eq!(summary["hourlyRequestCount"], 0);
        assert_eq!(summary["apiKeys"].as_array().expect("API keys").len(), 2);
        let client = api_keys::service::find_api_key_client(h.state.api_keys.as_ref(), &raw)
            .await
            .expect("a query")
            .expect("a live API key");
        assert_eq!(client.user_id, user.id);
        assert_eq!(
            (
                client.hourly_request_limit,
                client.per_second_request_limit,
                client.hourly_ip_request_limit
            ),
            (500, 10, Some(1500))
        );
        let api_key_id = summary["apiKeys"][0]["id"].as_i64().expect("id");
        let delete_path = format!("/account/api-keys/{api_key_id}?userId={}", user.id);
        assert_eq!(
            h.call("DELETE", &delete_path, Some(INTERNAL_STATIC_API_KEY), None)
                .await
                .status,
            StatusCode::NO_CONTENT
        );
        let again = h
            .call("DELETE", &delete_path, Some(INTERNAL_STATIC_API_KEY), None)
            .await;
        assert_eq!(again.status, StatusCode::NOT_FOUND);
        assert_eq!(again.json()["detail"], "API key not found");
        assert_eq!(
            h.call(
                "GET",
                "/account/users/-1/api-keys",
                Some(INTERNAL_STATIC_API_KEY),
                None
            )
            .await
            .status,
            StatusCode::NOT_FOUND
        );
    })
    .await;
}

#[tokio::test]
async fn a_real_api_key_is_limited_by_its_plan_and_its_usage_is_flushed() {
    let Some(h) = harness().await else { return };
    h.isolated("usage", |h, email| async move {
        let user = users::service::upsert_user(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let raw =
            api_keys::service::create_api_key(h.state.api_keys.as_ref(), user.id, Some("limits"))
                .await
                .expect("an API key")
                .value;
        let sent = h.call("GET", "/v1/meters", Some(&raw), None).await;
        assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
        assert_eq!(sent.header("x-ratelimit-limit"), Some("500"));
        assert_eq!(sent.header("x-ratelimit-remaining"), Some("499"));
        let recorder = qafiyah_api::features::accounts::usage::service::UsageRecorder::default();
        let api_key_id = h
            .state
            .api_keys
            .list_active_by_user_id(user.id)
            .await
            .expect("API keys")[0]
            .id;
        recorder.record_request(api_key_id, 500_000);
        assert_eq!(
            recorder
                .flush_to(&PgUsageRepository::new(h.accounts.clone()))
                .await
                .expect("flush"),
            1
        );
        recorder.record_request(api_key_id, 500_000);
        recorder.record_request(api_key_id, 500_000);
        assert_eq!(
            recorder
                .flush_to(&PgUsageRepository::new(h.accounts.clone()))
                .await
                .expect("flush"),
            1
        );
        let mut conn = h.accounts.get().await.expect("an accounts connection");
        let used: i32 = usage_hourly::table
            .filter(usage_hourly::api_key_id.eq(api_key_id))
            .select(usage_hourly::request_count)
            .first(&mut conn)
            .await
            .expect("a row");
        assert_eq!(used, 3, "a later flush adds to the same hour");
    })
    .await;
}

#[tokio::test]
async fn a_revoked_api_key_loses_its_plan_on_the_next_request() {
    let Some(h) = harness().await else { return };
    h.isolated("revoked", |h, email| async move {
        let user = users::service::upsert_user(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let raw =
            api_keys::service::create_api_key(h.state.api_keys.as_ref(), user.id, Some("revoked"))
                .await
                .expect("an API key")
                .value;
        let cached = h.call("GET", "/v1/meters", Some(&raw), None).await;
        assert_eq!(cached.header("x-ratelimit-limit"), Some("500"));
        let api_key_id = h
            .state
            .api_keys
            .list_active_by_user_id(user.id)
            .await
            .expect("API keys")[0]
            .id;
        let revoke = format!("/account/api-keys/{api_key_id}?userId={}", user.id);
        assert_eq!(
            h.call("DELETE", &revoke, Some(INTERNAL_STATIC_API_KEY), None)
                .await
                .status,
            StatusCode::NO_CONTENT
        );
        let after = h.call("GET", "/v1/meters", Some(&raw), None).await;
        assert_ne!(after.header("x-ratelimit-limit"), Some("500"));
    })
    .await;
}

#[tokio::test]
async fn usage_that_cannot_be_stored_as_counted_is_refused_and_writes_nothing() {
    let Some(h) = harness().await else { return };
    h.isolated("usage-range", |h, email| async move {
        let user = users::service::upsert_user(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        api_keys::service::create_api_key(h.state.api_keys.as_ref(), user.id, None)
            .await
            .expect("an API key");
        let api_key_id = h
            .state
            .api_keys
            .list_active_by_user_id(user.id)
            .await
            .expect("API keys")[0]
            .id;
        let usage = PgUsageRepository::new(h.accounts.clone());
        assert!(
            usage
                .upsert(&[UsageCount {
                    api_key_id,
                    hour_index: i64::MAX,
                    request_count: 1,
                }])
                .await
                .is_err(),
            "an hour past the calendar"
        );
        assert!(
            usage
                .upsert(&[UsageCount {
                    api_key_id,
                    hour_index: 500_000,
                    request_count: u32::MAX,
                }])
                .await
                .is_err(),
            "a count past the column's range"
        );
        let mut conn = h.accounts.get().await.expect("an accounts connection");
        let rows: i64 = usage_hourly::table
            .filter(usage_hourly::api_key_id.eq(api_key_id))
            .count()
            .get_result(&mut conn)
            .await
            .expect("a count");
        assert_eq!(rows, 0);
    })
    .await;
}

#[tokio::test]
async fn the_same_provider_identity_with_a_new_email_keeps_its_user_and_api_keys() {
    let Some(h) = harness().await else { return };
    let first = unique_email("email-change");
    let second = unique_email("email-change-next");
    let third = unique_email("email-change-taken");
    let uid = format!("uid-{first}");

    let mut identity = users::types::Identity {
        provider: "google".into(),
        provider_user_id: uid,
        email: first.clone(),
        display_name: Some("Test User".into()),
        avatar_url: None,
    };

    let original = users::service::upsert_user(h.state.users.as_ref(), &identity)
        .await
        .expect("a user");
    let created =
        api_keys::service::create_api_key(h.state.api_keys.as_ref(), original.id, Some("kept"))
            .await
            .expect("an API key");

    identity.email = second.clone();
    let relinked = users::service::upsert_user(h.state.users.as_ref(), &identity)
        .await
        .expect("relinked");
    assert_eq!(relinked.id, original.id, "the identity keeps its user");
    assert_eq!(relinked.email, second, "the email follows the identity");

    let listed = h
        .state
        .api_keys
        .list_active_by_user_id(original.id)
        .await
        .expect("API keys");
    assert_eq!(listed.len(), 1);
    assert_eq!(
        listed[0].prefix, created.prefix,
        "the API key stays attached"
    );

    users::service::upsert_user(
        h.state.users.as_ref(),
        &users::types::Identity {
            provider: "github".into(),
            provider_user_id: "gh-other".into(),
            email: third.clone(),
            display_name: None,
            avatar_url: None,
        },
    )
    .await
    .expect("a second user");

    identity.email = third.clone();
    assert!(
        matches!(
            users::service::upsert_user(h.state.users.as_ref(), &identity).await,
            Err(users::types::UserError::EmailTaken)
        ),
        "an email owned by another user is refused"
    );

    for email in [&first, &second, &third] {
        h.delete_user(email).await;
    }
}

#[tokio::test]
async fn creating_an_api_key_for_an_unknown_user_is_a_not_found() {
    let Some(h) = harness().await else { return };
    let sent = h
        .call(
            "POST",
            "/account/api-keys",
            Some(INTERNAL_STATIC_API_KEY),
            Some(json!({ "userId": -1, "label": null })),
        )
        .await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND, "{}", sent.body);
    assert_eq!(sent.json()["detail"], "User not found");
}

#[tokio::test]
async fn the_issue_api_key_command_normalizes_the_email_issues_working_api_keys_and_stops_at_the_cap()
 {
    let Some(h) = harness().await else { return };
    let url = std::env::var("QAFIYAH_TEST_ACCOUNTS_DATABASE_URL").expect("the accounts URL");
    h.isolated("issue-api-key", |h, email| async move {
        let run = |label: &str| {
            std::process::Command::new(env!("CARGO_BIN_EXE_issue-api-key"))
                .arg(format!("  {}  ", email.to_uppercase()))
                .arg(label)
                .env("ACCOUNTS_DATABASE_URL", &url)
                .output()
                .expect("the command runs")
        };
        let first = run("one");
        assert!(first.status.success(), "{first:?}");
        let printed = String::from_utf8(first.stdout).expect("UTF-8 output");
        assert!(
            printed.contains(&format!("user:    {email} (id ")),
            "{printed}"
        );
        let raw = printed
            .lines()
            .find_map(|line| line.strip_prefix("API key: "))
            .expect("the printed API key")
            .to_string();
        assert!(api_keys::service::is_well_formed_api_key(&raw));
        let client = api_keys::service::find_api_key_client(h.state.api_keys.as_ref(), &raw)
            .await
            .expect("a query");
        assert!(client.is_some(), "the issued API key authenticates");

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
async fn one_user_cannot_see_revoke_or_end_the_api_keys_and_sessions_of_another() {
    let Some(h) = harness().await else { return };
    h.isolated("owner", |h, owner_email| async move {
        h.clone()
            .isolated("other", |h, other_email| async move {
                let owner =
                    users::service::upsert_user(h.state.users.as_ref(), &identity(&owner_email))
                        .await
                        .expect("the owner");
                let other =
                    users::service::upsert_user(h.state.users.as_ref(), &identity(&other_email))
                        .await
                        .expect("the other user");
                let created = h
                    .call(
                        "POST",
                        "/account/api-keys",
                        Some(INTERNAL_STATIC_API_KEY),
                        Some(json!({ "userId": owner.id, "label": "owner" })),
                    )
                    .await;
                assert_eq!(created.status, StatusCode::OK, "{}", created.body);
                let raw = created.json()["value"].as_str().expect("value").to_string();
                let owner_summary = h
                    .call(
                        "GET",
                        &format!("/account/users/{}/api-keys", owner.id),
                        Some(INTERNAL_STATIC_API_KEY),
                        None,
                    )
                    .await
                    .json();
                let api_key_id = owner_summary["apiKeys"][0]["id"].as_i64().expect("id");
                let other_summary = h
                    .call(
                        "GET",
                        &format!("/account/users/{}/api-keys", other.id),
                        Some(INTERNAL_STATIC_API_KEY),
                        None,
                    )
                    .await
                    .json();
                assert_eq!(other_summary["apiKeys"], json!([]));
                let stolen = h
                    .call(
                        "DELETE",
                        &format!("/account/api-keys/{api_key_id}?userId={}", other.id),
                        Some(INTERNAL_STATIC_API_KEY),
                        None,
                    )
                    .await;
                assert_eq!(stolen.status, StatusCode::NOT_FOUND);
                assert_eq!(stolen.json()["detail"], "API key not found");
                let client =
                    api_keys::service::find_api_key_client(h.state.api_keys.as_ref(), &raw)
                        .await
                        .expect("a query")
                        .expect("the owner's API key is still live");
                assert_eq!(client.user_id, owner.id);
                let session =
                    sessions::service::create_session(h.state.sessions.as_ref(), owner.id)
                        .await
                        .expect("a session");
                assert_eq!(
                    h.call(
                        "DELETE",
                        "/account/sessions",
                        Some(INTERNAL_STATIC_API_KEY),
                        Some(json!({ "userId": other.id }))
                    )
                    .await
                    .status,
                    StatusCode::NO_CONTENT
                );
                let resolved =
                    sessions::service::find_user_by_session(h.state.sessions.as_ref(), &session)
                        .await
                        .expect("a query")
                        .expect("the owner's session is still live");
                assert_eq!(resolved.id, owner.id);
            })
            .await;
    })
    .await;
}

#[tokio::test]
async fn parallel_api_key_creations_for_one_user_never_pass_the_cap() {
    let Some(h) = harness().await else { return };
    h.isolated("parallel-api-keys", |h, email| async move {
        let user = users::service::upsert_user(h.state.users.as_ref(), &identity(&email))
            .await
            .expect("a user");
        let attempts: Vec<_> = (0..10)
            .map(|n| {
                let h = h.clone();
                tokio::spawn(async move {
                    h.call(
                        "POST",
                        "/account/api-keys",
                        Some(INTERNAL_STATIC_API_KEY),
                        Some(json!({ "userId": user.id, "label": format!("API key {n}") })),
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
        let summary = h
            .call(
                "GET",
                &format!("/account/users/{}/api-keys", user.id),
                Some(INTERNAL_STATIC_API_KEY),
                None,
            )
            .await
            .json();
        assert_eq!(summary["apiKeys"].as_array().expect("API keys").len(), 2);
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
