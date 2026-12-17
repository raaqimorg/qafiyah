use crate::database::StoreError;
use crate::features::accounts::users::repository::UserRepository;
use crate::features::accounts::users::types::{Identity, User, UserError};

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

pub async fn upsert_user_by_email(
    users: &dyn UserRepository,
    raw: &str,
) -> Result<User, StoreError> {
    users.upsert_by_email(&normalize_email(raw)).await
}

pub async fn upsert_user(
    users: &dyn UserRepository,
    identity: &Identity,
) -> Result<User, UserError> {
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

    fn identity(provider: &str, provider_user_id: &str, email: &str) -> Identity {
        Identity {
            provider: provider.to_string(),
            provider_user_id: provider_user_id.to_string(),
            email: email.to_string(),
            display_name: Some("Test User".to_string()),
            avatar_url: None,
        }
    }

    #[test]
    fn an_identity_carries_the_provider_and_its_stable_provider_user_id() {
        let id = identity("google", "12345", "a@example.test");
        assert_eq!(id.provider, "google");
        assert_eq!(id.provider_user_id, "12345");
    }

    #[test]
    fn emails_are_compared_case_insensitively() {
        assert_eq!(normalize_email("A@Example.TEST"), "a@example.test");
        assert_eq!(normalize_email("  a@example.test "), "a@example.test");
    }
}
