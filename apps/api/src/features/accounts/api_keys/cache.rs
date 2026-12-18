use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use crate::database::StoreError;
use crate::features::accounts::api_keys::repository::ApiKeyRepository;
use crate::features::accounts::api_keys::service::find_api_key_client;
use crate::features::accounts::api_keys::types::ApiKeyClient;

pub const API_KEY_CACHE_LIFETIME_SECONDS: i64 = 60;
pub const API_KEY_CACHE_MISS_LIFETIME_SECONDS: i64 = 5;
pub const API_KEY_CACHE_MAX_ENTRY_COUNT: usize = 10_000;
pub const API_KEY_LOOKUP_TIMEOUT_MILLISECONDS: u64 = 500;

struct Entry {
    client: Option<ApiKeyClient>,
    stored_at_seconds: i64,
    lifetime_seconds: i64,
}

impl Entry {
    fn is_expired(&self, now_seconds: i64) -> bool {
        now_seconds.saturating_sub(self.stored_at_seconds) >= self.lifetime_seconds
    }
}

#[derive(Default)]
pub struct ApiKeyCache {
    entries: Mutex<HashMap<String, Entry>>,
    misses: Mutex<HashMap<String, Entry>>,
}

fn locked(map: &Mutex<HashMap<String, Entry>>) -> MutexGuard<'_, HashMap<String, Entry>> {
    map.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl ApiKeyCache {
    fn entries(&self) -> MutexGuard<'_, HashMap<String, Entry>> {
        locked(&self.entries)
    }

    fn misses(&self) -> MutexGuard<'_, HashMap<String, Entry>> {
        locked(&self.misses)
    }

    pub fn get(&self, raw: &str, now_seconds: i64) -> Option<Option<ApiKeyClient>> {
        if let Some(entry) = self.entries().get(raw)
            && !entry.is_expired(now_seconds)
        {
            return Some(entry.client);
        }
        let misses = self.misses();
        let entry = misses.get(raw)?;
        if entry.is_expired(now_seconds) {
            return None;
        }
        Some(entry.client)
    }

    pub fn insert_result(&self, raw: &str, client: Option<ApiKeyClient>, now_seconds: i64) {
        self.insert_entry(raw, client, now_seconds, API_KEY_CACHE_LIFETIME_SECONDS);
    }

    fn insert_failure(&self, raw: &str, now_seconds: i64) {
        self.insert_entry(raw, None, now_seconds, API_KEY_CACHE_MISS_LIFETIME_SECONDS);
    }

    fn insert_entry(
        &self,
        raw: &str,
        client: Option<ApiKeyClient>,
        now_seconds: i64,
        lifetime_seconds: i64,
    ) {
        let mut entries = if client.is_some() {
            self.misses().remove(raw);
            self.entries()
        } else {
            self.entries().remove(raw);
            self.misses()
        };
        if entries.len() >= API_KEY_CACHE_MAX_ENTRY_COUNT {
            entries.retain(|_, entry| !entry.is_expired(now_seconds));
        }
        if entries.len() >= API_KEY_CACHE_MAX_ENTRY_COUNT {
            entries.clear();
        }
        entries.insert(
            raw.to_string(),
            Entry {
                client,
                stored_at_seconds: now_seconds,
                lifetime_seconds,
            },
        );
    }

    pub fn remove_api_key(&self, api_key_id: i64) {
        self.entries().retain(|_, entry| {
            entry
                .client
                .is_none_or(|client| client.api_key_id != api_key_id)
        });
    }

    pub fn len(&self) -> usize {
        self.entries().len().saturating_add(self.misses().len())
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    pub async fn find_or_load_client(
        &self,
        api_keys: &dyn ApiKeyRepository,
        raw: &str,
        now_seconds: i64,
    ) -> Result<Option<ApiKeyClient>, StoreError> {
        if let Some(cached) = self.get(raw, now_seconds) {
            return Ok(cached);
        }
        let loaded = tokio::time::timeout(
            Duration::from_millis(API_KEY_LOOKUP_TIMEOUT_MILLISECONDS),
            find_api_key_client(api_keys, raw),
        )
        .await;
        let client = match loaded {
            Ok(Ok(client)) => client,
            Ok(Err(error)) => {
                self.insert_failure(raw, now_seconds);
                return Err(error);
            }
            Err(_) => {
                self.insert_failure(raw, now_seconds);
                return Err(StoreError::Database("api key lookup timed out".to_string()));
            }
        };
        self.insert_result(raw, client, now_seconds);
        Ok(client)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::accounts::api_keys::types::{ApiKeyError, ApiKeySummary, NewApiKey, Plan};

    fn client(api_key_id: i64) -> ApiKeyClient {
        ApiKeyClient {
            api_key_id,
            user_id: 42,
            hourly_request_limit: 500,
            per_second_request_limit: 10,
            hourly_ip_request_limit: Some(1_500),
        }
    }

    #[test]
    fn a_flood_of_unknown_api_keys_never_evicts_a_known_api_key() {
        let cache = ApiKeyCache::default();
        cache.insert_result("qaf_known", Some(client(1)), 0);
        for n in 0..=API_KEY_CACHE_MAX_ENTRY_COUNT {
            cache.insert_result(&format!("qaf_unknown_{n}"), None, 0);
        }
        assert_eq!(
            cache.get("qaf_known", 1).map(|r| r.map(|k| k.api_key_id)),
            Some(Some(1))
        );
    }

    #[test]
    fn a_full_cache_drops_its_expired_entries_before_a_fresh_one() {
        let cache = ApiKeyCache::default();
        for n in 1..API_KEY_CACHE_MAX_ENTRY_COUNT {
            cache.insert_result(&format!("qaf_old_{n}"), Some(client(2)), 0);
        }
        cache.insert_result("qaf_fresh", Some(client(1)), 100);
        cache.insert_result("qaf_next", Some(client(3)), 100);
        assert_eq!(
            cache.get("qaf_fresh", 101).map(|r| r.map(|k| k.api_key_id)),
            Some(Some(1))
        );
        assert_eq!(cache.len(), 2);
    }

    #[test]
    fn a_cached_client_carries_its_user_and_every_request_limit() {
        let cache = ApiKeyCache::default();
        cache.insert_result("qaf_a", Some(client(1)), 0);
        let cached = cache.get("qaf_a", 0).flatten().expect("a hit");
        assert_eq!(cached.api_key_id, 1);
        assert_eq!(cached.user_id, 42);
        assert_eq!(cached.hourly_request_limit, 500);
        assert_eq!(cached.per_second_request_limit, 10);
        assert_eq!(cached.hourly_ip_request_limit, Some(1_500));
    }

    #[test]
    fn a_removed_api_key_is_no_longer_cached_and_other_api_keys_stay() {
        let cache = ApiKeyCache::default();
        cache.insert_result("qaf_a", Some(client(1)), 0);
        cache.insert_result("qaf_b", Some(client(2)), 0);
        cache.remove_api_key(1);
        assert_eq!(cache.get("qaf_a", 1), None);
        assert_eq!(
            cache.get("qaf_b", 1).map(|r| r.map(|k| k.api_key_id)),
            Some(Some(2))
        );
    }

    #[test]
    fn a_stored_hit_is_returned_within_its_lifetime() {
        let cache = ApiKeyCache::default();
        cache.insert_result("qaf_a", Some(client(1)), 0);
        assert_eq!(
            cache.get("qaf_a", 59).map(|r| r.map(|k| k.api_key_id)),
            Some(Some(1))
        );
    }

    #[test]
    fn an_entry_expires_once_its_lifetime_has_passed() {
        let cache = ApiKeyCache::default();
        cache.insert_result("qaf_a", Some(client(1)), 0);
        assert!(cache.get("qaf_a", 60).is_none());
    }

    #[test]
    fn a_miss_is_cached_so_invalid_api_keys_do_not_hit_the_database() {
        let cache = ApiKeyCache::default();
        cache.insert_result("qaf_bad", None, 0);
        assert_eq!(cache.get("qaf_bad", 10), Some(None));
    }

    #[test]
    fn an_unknown_api_key_is_not_a_cached_miss() {
        let cache = ApiKeyCache::default();
        assert!(cache.get("qaf_never_seen", 0).is_none());
    }

    struct Failing {
        hangs: bool,
    }

    #[async_trait::async_trait]
    impl ApiKeyRepository for Failing {
        async fn find_by_hash(&self, _: &[u8; 32]) -> Result<Option<ApiKeyClient>, StoreError> {
            if self.hangs {
                tokio::time::sleep(Duration::from_secs(60)).await;
            }
            Err(StoreError::Database("unreachable".into()))
        }
        async fn list_active_by_user_id(&self, _: i64) -> Result<Vec<ApiKeySummary>, StoreError> {
            Err(StoreError::Database("unreachable".into()))
        }
        async fn find_plan_by_user_id(&self, _: i64) -> Result<Option<Plan>, StoreError> {
            Err(StoreError::Database("unreachable".into()))
        }
        async fn create(
            &self,
            _: i64,
            _: &NewApiKey,
            _: Option<&str>,
            _: i64,
        ) -> Result<(), ApiKeyError> {
            Err(StoreError::Database("unreachable".into()).into())
        }
        async fn update_revoked_at(&self, _: i64, _: i64) -> Result<bool, StoreError> {
            Err(StoreError::Database("unreachable".into()))
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_lookup_that_hangs_gives_up_and_is_cached_as_a_short_lived_miss() {
        let cache = ApiKeyCache::default();
        let outcome = cache
            .find_or_load_client(&Failing { hangs: true }, "qaf_hanging", 0)
            .await;
        assert!(outcome.is_err_and(|error| error.to_string().contains("timed out")));
        assert_eq!(cache.get("qaf_hanging", 1), Some(None));
    }

    #[tokio::test]
    async fn a_lookup_failure_is_cached_as_a_short_lived_miss() {
        let cache = ApiKeyCache::default();
        assert!(
            cache
                .find_or_load_client(&Failing { hangs: false }, "qaf_failing", 0)
                .await
                .is_err()
        );
        assert_eq!(cache.get("qaf_failing", 1), Some(None));
        assert!(cache.get("qaf_failing", 6).is_none());
    }

    #[test]
    fn the_cache_is_cleared_when_it_grows_past_its_max_entry_count() {
        let cache = ApiKeyCache::default();
        for i in 0..API_KEY_CACHE_MAX_ENTRY_COUNT {
            cache.insert_result(
                &format!("qaf_{i}"),
                Some(client(i64::try_from(i).expect("small index"))),
                0,
            );
        }
        assert_eq!(cache.len(), API_KEY_CACHE_MAX_ENTRY_COUNT);
        cache.insert_result("qaf_one_too_many", Some(client(-1)), 0);
        assert_eq!(cache.len(), 1);
    }
}
