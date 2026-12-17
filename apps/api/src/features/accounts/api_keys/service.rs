use rand::RngExt;
use sha2::{Digest, Sha256};

use crate::database::StoreError;
use crate::features::accounts::api_keys::repository::ApiKeyRepository;
use crate::features::accounts::api_keys::types::{ApiKeyClient, ApiKeyError, NewApiKey};

pub const API_KEY_HEADER: &str = "x-api-key";
pub const API_KEY_PREFIX: &str = "qaf_";
pub const API_KEY_BODY_CHARACTER_COUNT: usize = 32;
pub const API_KEY_PREFIX_CHARACTER_COUNT: usize = 12;
pub const MAX_ACTIVE_API_KEYS_PER_USER: i64 = 2;

const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

const UNBIASED_CEILING: u8 = 248;

pub fn generate_api_key() -> NewApiKey {
    let mut rng = rand::rng();
    let target_len = API_KEY_PREFIX
        .len()
        .saturating_add(API_KEY_BODY_CHARACTER_COUNT);
    let mut value = String::with_capacity(target_len);
    value.push_str(API_KEY_PREFIX);
    while value.len() < target_len {
        let byte: u8 = rng.random();
        if byte >= UNBIASED_CEILING {
            continue;
        }
        let Some(&ch) = ALPHABET.get(usize::from(byte).rem_euclid(ALPHABET.len())) else {
            continue;
        };
        value.push(char::from(ch));
    }
    let hash = hash_api_key(&value);
    let prefix = api_key_prefix(&value);
    NewApiKey {
        value,
        prefix,
        hash,
    }
}

pub fn hash_api_key(raw: &str) -> [u8; 32] {
    Sha256::digest(raw.as_bytes()).into()
}

pub fn api_key_prefix(raw: &str) -> String {
    raw.chars().take(API_KEY_PREFIX_CHARACTER_COUNT).collect()
}

pub fn is_well_formed_api_key(raw: &str) -> bool {
    let Some(body) = raw.strip_prefix(API_KEY_PREFIX) else {
        return false;
    };
    body.len() == API_KEY_BODY_CHARACTER_COUNT && body.bytes().all(|b| b.is_ascii_alphanumeric())
}

pub async fn find_api_key_client(
    api_keys: &dyn ApiKeyRepository,
    raw: &str,
) -> Result<Option<ApiKeyClient>, StoreError> {
    api_keys.find_by_hash(&hash_api_key(raw)).await
}

pub async fn create_api_key(
    api_keys: &dyn ApiKeyRepository,
    user_id: i64,
    label: Option<&str>,
) -> Result<NewApiKey, ApiKeyError> {
    let api_key = generate_api_key();
    api_keys
        .create(user_id, &api_key, label, MAX_ACTIVE_API_KEYS_PER_USER)
        .await?;
    Ok(api_key)
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;

    #[test]
    fn a_generated_key_has_the_documented_shape() {
        let key = generate_api_key();
        assert!(key.value.starts_with(API_KEY_PREFIX));
        assert_eq!(
            key.value.len(),
            API_KEY_PREFIX.len() + API_KEY_BODY_CHARACTER_COUNT
        );
        assert!(
            key.value
                .chars()
                .skip(API_KEY_PREFIX.len())
                .all(|c| c.is_ascii_alphanumeric())
        );
    }

    #[test]
    fn generated_keys_draw_on_every_character_of_the_alphabet() {
        let used: HashSet<char> = (0..200)
            .flat_map(|_| {
                generate_api_key()
                    .value
                    .chars()
                    .skip(API_KEY_PREFIX.len())
                    .collect::<Vec<_>>()
            })
            .collect();
        assert_eq!(used.len(), ALPHABET.len());
    }

    #[test]
    fn the_prefix_is_the_leading_slice_of_the_raw_key() {
        let key = generate_api_key();
        assert_eq!(
            key.prefix,
            key.value
                .get(..API_KEY_PREFIX_CHARACTER_COUNT)
                .expect("a long key")
        );
        assert_eq!(api_key_prefix(&key.value), key.prefix);
    }

    #[test]
    fn the_stored_hash_is_reproducible_from_the_raw_key() {
        let key = generate_api_key();
        assert_eq!(hash_api_key(&key.value), key.hash);
    }

    #[test]
    fn two_generated_keys_never_collide() {
        let mut seen = HashSet::new();
        for _ in 0..1_000 {
            assert!(seen.insert(generate_api_key().value));
        }
    }

    #[test]
    fn hashing_is_stable_across_calls_and_differs_per_input() {
        assert_eq!(hash_api_key("qaf_aaaa"), hash_api_key("qaf_aaaa"));
        assert_ne!(hash_api_key("qaf_aaaa"), hash_api_key("qaf_aaab"));
    }

    #[test]
    fn hashing_matches_the_standard_sha256_vector_so_stored_keys_survive_upgrades() {
        let hex: String = hash_api_key("abc")
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        assert_eq!(
            hex,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn a_short_key_yields_a_prefix_no_longer_than_itself() {
        assert_eq!(api_key_prefix("qaf_ab"), "qaf_ab");
    }

    #[test]
    fn a_key_is_well_formed_only_with_the_prefix_and_thirty_two_alphanumerics() {
        assert!(is_well_formed_api_key(
            "qaf_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef"
        ));
        assert!(is_well_formed_api_key(
            "qaf_00000000000000000000000000000000"
        ));
        for raw in [
            "",
            "qaf_",
            "qaf_short",
            "qaf_ABCDEFGHIJKLMNOPQRSTUVWXYZabcde",
            "qaf_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefg",
            "qaf_ABCDEFGHIJKLMNOPQRSTUVWXYZabcde-",
            "xaf_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef",
            "QAF_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef",
        ] {
            assert!(!is_well_formed_api_key(raw), "should reject {raw:?}");
        }
    }
}
