use async_trait::async_trait;

use crate::domain::StoreError;

#[derive(Debug)]
pub struct Identity {
    pub provider: String,
    pub provider_uid: String,
    pub email: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Debug)]
pub struct Profile {
    pub id: i64,
    pub email: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
}

pub fn normalize_email(raw: &str) -> String {
    raw.trim()
        .chars()
        .flat_map(|letter| {
            let lower: Vec<char> = letter.to_lowercase().collect();
            if !letter.is_ascii() && lower.iter().any(char::is_ascii) {
                vec![letter]
            } else {
                lower
            }
        })
        .collect()
}

#[derive(Debug, thiserror::Error)]
pub enum UpsertError {
    #[error("this email already belongs to a different account")]
    EmailTaken,
    #[error(transparent)]
    Store(#[from] StoreError),
}

#[async_trait]
pub trait UserRepository: Send + Sync {
    async fn upsert(&self, identity: &Identity, email: &str) -> Result<Profile, UpsertError>;
    async fn find_or_create(&self, email: &str) -> Result<Profile, StoreError>;
}

pub async fn for_email(users: &dyn UserRepository, raw: &str) -> Result<Profile, StoreError> {
    users.find_or_create(&normalize_email(raw)).await
}

pub async fn upsert(
    users: &dyn UserRepository,
    identity: &Identity,
) -> Result<Profile, UpsertError> {
    users
        .upsert(identity, &normalize_email(&identity.email))
        .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emails_are_trimmed_and_lowercased() {
        assert_eq!(normalize_email("  Kate@Example.COM "), "kate@example.com");
        assert_eq!(normalize_email("ÉLISE@example.com"), "élise@example.com");
    }

    #[test]
    fn a_non_ascii_letter_never_folds_into_an_ascii_address() {
        assert_eq!(
            normalize_email("\u{212A}ate@example.com"),
            "\u{212A}ate@example.com"
        );
        assert_ne!(
            normalize_email("\u{212A}ate@example.com"),
            "kate@example.com"
        );
        assert_ne!(
            normalize_email("\u{130}vy@example.com"),
            normalize_email("ivy@example.com")
        );
    }

    fn identity(provider: &str, uid: &str, email: &str) -> Identity {
        Identity {
            provider: provider.to_string(),
            provider_uid: uid.to_string(),
            email: email.to_string(),
            display_name: Some("Test User".to_string()),
            avatar_url: None,
        }
    }

    #[test]
    fn an_identity_carries_the_provider_and_its_stable_uid() {
        let id = identity("google", "12345", "a@example.test");
        assert_eq!(id.provider, "google");
        assert_eq!(id.provider_uid, "12345");
    }

    #[test]
    fn emails_are_compared_case_insensitively() {
        assert_eq!(normalize_email("A@Example.TEST"), "a@example.test");
        assert_eq!(normalize_email("  a@example.test "), "a@example.test");
    }
}
