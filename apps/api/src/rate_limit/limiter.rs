use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use crate::rate_limit::buckets::{Bucket, RequestLimit};

pub const RATE_LIMIT_MAX_WINDOW_COUNT: usize = 500_000;

#[derive(Clone, Copy, Debug)]
pub struct LimitCheck {
    pub is_allowed: bool,
    pub sustained: Decision,
    pub reported: Decision,
    pub refused: Option<Decision>,
    pub refused_bucket: Option<Bucket>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Decision {
    pub is_allowed: bool,
    pub limit: u32,
    pub remaining_count: u32,
    pub reset_at: i64,
}

struct Window {
    expires_at: i64,
    request_count: u32,
}

#[derive(Default)]
pub struct Limiter {
    windows: Mutex<HashMap<Bucket, Window>>,
}

impl Limiter {
    fn windows(&self) -> MutexGuard<'_, HashMap<Bucket, Window>> {
        self.windows
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn evict_to_max_count(windows: &mut HashMap<Bucket, Window>, now: i64) {
        if windows.len() < RATE_LIMIT_MAX_WINDOW_COUNT {
            return;
        }
        windows.retain(|_, window| now < window.expires_at);
        if windows.len() >= RATE_LIMIT_MAX_WINDOW_COUNT {
            windows.retain(|bucket, _| !bucket.is_per_ip());
        }
        if windows.len() >= RATE_LIMIT_MAX_WINDOW_COUNT {
            windows.clear();
        }
    }

    #[expect(
        clippy::expect_used,
        reason = "request_limits always carries the sustained limit as its first entry"
    )]
    pub fn check_limits(&self, request_limits: &[RequestLimit], now: i64) -> LimitCheck {
        let mut windows = self.windows();
        Self::evict_to_max_count(&mut windows, now);

        let current: Vec<(i64, u32)> = request_limits
            .iter()
            .map(|request_limit| {
                let expires_at = now
                    .div_euclid(request_limit.window_seconds)
                    .saturating_add(1)
                    .saturating_mul(request_limit.window_seconds);
                match windows.get(&request_limit.bucket) {
                    Some(window) if window.expires_at >= expires_at => {
                        (window.expires_at, window.request_count)
                    }
                    _ => (expires_at, 0),
                }
            })
            .collect();
        let is_allowed = request_limits
            .iter()
            .zip(&current)
            .all(|(request_limit, &(_, request_count))| request_count < request_limit.limit);

        let decisions: Vec<Decision> = request_limits
            .iter()
            .zip(current)
            .map(|(request_limit, (expires_at, request_count))| {
                let counted = if is_allowed {
                    let counted = request_count.saturating_add(1);
                    windows.insert(
                        request_limit.bucket,
                        Window {
                            expires_at,
                            request_count: counted,
                        },
                    );
                    counted
                } else {
                    request_count
                };
                Decision {
                    is_allowed: request_count < request_limit.limit,
                    limit: request_limit.limit,
                    remaining_count: request_limit.limit.saturating_sub(counted),
                    reset_at: expires_at,
                }
            })
            .collect();

        let sustained = decisions
            .first()
            .copied()
            .expect("request_limits always carries the sustained limit as its first entry");
        let sustained_window_seconds = request_limits
            .first()
            .map(|request_limit| request_limit.window_seconds);
        let reported = request_limits
            .iter()
            .zip(&decisions)
            .filter(|(request_limit, _)| {
                Some(request_limit.window_seconds) == sustained_window_seconds
            })
            .map(|(_, decision)| *decision)
            .min_by_key(|decision| decision.remaining_count)
            .unwrap_or(sustained);
        let refusal = request_limits
            .iter()
            .zip(decisions)
            .find(|(_, decision)| !decision.is_allowed);
        LimitCheck {
            is_allowed,
            sustained,
            reported,
            refused: refusal.map(|(_, decision)| decision),
            refused_bucket: refusal.map(|(request_limit, _)| request_limit.bucket),
        }
    }

    pub fn remove_expired_windows(&self, now: i64) {
        self.windows().retain(|_, window| now < window.expires_at);
    }

    pub fn window_count(&self) -> usize {
        self.windows().len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::{IpAddr, Ipv6Addr};

    use crate::features::accounts::api_keys::types::ApiKeyClient;
    use crate::rate_limit::buckets::{
        API_KEY_LOOKUP_HOURLY_REQUEST_LIMIT, IPV6_BLOCK_MULTIPLIER, McpRequestLimits,
        PER_SECOND_WINDOW_SECONDS, SECONDS_PER_HOUR, VISITOR_HOURLY_REQUEST_LIMIT,
        api_key_lookup_request_limits, mcp_request_limits_for, request_limits_for_client,
        visitor_request_limits,
    };

    fn ip(last: u8) -> Bucket {
        Bucket::AnonymousIp(IpAddr::from([192, 0, 2, last]))
    }

    fn hourly_limit(bucket: Bucket, limit: u32) -> Vec<RequestLimit> {
        vec![RequestLimit {
            bucket,
            limit,
            window_seconds: SECONDS_PER_HOUR,
        }]
    }

    fn user_limits(
        user_id: i64,
        hourly_request_limit: u32,
        per_second_request_limit: u32,
    ) -> Vec<RequestLimit> {
        vec![
            RequestLimit {
                bucket: Bucket::UserHourly(user_id),
                limit: hourly_request_limit,
                window_seconds: SECONDS_PER_HOUR,
            },
            RequestLimit {
                bucket: Bucket::UserPerSecond(user_id),
                limit: per_second_request_limit,
                window_seconds: PER_SECOND_WINDOW_SECONDS,
            },
        ]
    }

    fn client(hourly_ip_request_limit: Option<u32>) -> ApiKeyClient {
        ApiKeyClient {
            api_key_id: 7,
            user_id: 1,
            hourly_request_limit: 500,
            per_second_request_limit: 10,
            hourly_ip_request_limit,
        }
    }

    fn full_map(expires_at: i64) -> HashMap<Bucket, Window> {
        (0..RATE_LIMIT_MAX_WINDOW_COUNT)
            .map(|i| {
                (
                    Bucket::UserHourly(i64::try_from(i).expect("fits i64")),
                    Window {
                        expires_at,
                        request_count: 1,
                    },
                )
            })
            .collect()
    }

    fn visitor_map(expires_at: i64) -> HashMap<Bucket, Window> {
        (0..RATE_LIMIT_MAX_WINDOW_COUNT)
            .map(|i| {
                let prefix = u128::try_from(i).expect("fits u128") << 64;
                (
                    Bucket::VisitorIp(IpAddr::V6(Ipv6Addr::from(prefix))),
                    Window {
                        expires_at,
                        request_count: 1,
                    },
                )
            })
            .collect()
    }

    #[test]
    fn the_first_request_in_a_window_is_allowed() {
        let limiter = Limiter::default();
        let outcome = limiter.check_limits(&hourly_limit(ip(1), 3), 0);
        assert!(outcome.is_allowed);
        assert_eq!(outcome.sustained.limit, 3);
        assert_eq!(outcome.sustained.remaining_count, 2);
    }

    #[test]
    fn a_bucket_is_refused_once_it_passes_its_request_limit() {
        let limiter = Limiter::default();
        for _ in 0..3 {
            assert!(limiter.check_limits(&hourly_limit(ip(1), 3), 0).is_allowed);
        }
        let outcome = limiter.check_limits(&hourly_limit(ip(1), 3), 0);
        assert!(!outcome.is_allowed);
        assert_eq!(outcome.sustained.remaining_count, 0);
    }

    #[test]
    fn a_new_window_resets_the_count() {
        let limiter = Limiter::default();
        for _ in 0..3 {
            limiter.check_limits(&hourly_limit(ip(1), 3), 0);
        }
        assert!(
            !limiter
                .check_limits(&hourly_limit(ip(1), 3), SECONDS_PER_HOUR - 1)
                .is_allowed
        );
        assert!(
            limiter
                .check_limits(&hourly_limit(ip(1), 3), SECONDS_PER_HOUR)
                .is_allowed
        );
    }

    #[test]
    fn uncached_api_key_lookups_stop_at_the_ip_request_limit() {
        let limiter = Limiter::default();
        let address = Some(IpAddr::from([192, 0, 2, 7]));
        for _ in 0..API_KEY_LOOKUP_HOURLY_REQUEST_LIMIT {
            assert!(
                limiter
                    .check_limits(&api_key_lookup_request_limits(address), 0)
                    .is_allowed
            );
        }
        assert!(
            !limiter
                .check_limits(&api_key_lookup_request_limits(address), 0)
                .is_allowed
        );
        let other = Some(IpAddr::from([192, 0, 2, 8]));
        assert!(
            limiter
                .check_limits(&api_key_lookup_request_limits(other), 0)
                .is_allowed
        );
    }

    #[test]
    fn a_late_request_counts_against_the_newer_window_instead_of_replacing_it() {
        let limiter = Limiter::default();
        let limits = hourly_limit(ip(1), 2);
        assert!(limiter.check_limits(&limits, SECONDS_PER_HOUR).is_allowed);
        assert!(
            limiter
                .check_limits(&limits, SECONDS_PER_HOUR - 1)
                .is_allowed
        );
        let refused = limiter.check_limits(&limits, SECONDS_PER_HOUR);
        assert!(!refused.is_allowed);
        assert_eq!(refused.sustained.reset_at, 2 * SECONDS_PER_HOUR);
    }

    #[test]
    fn two_buckets_do_not_share_a_window() {
        let limiter = Limiter::default();
        for _ in 0..3 {
            limiter.check_limits(&hourly_limit(ip(1), 3), 0);
        }
        assert!(!limiter.check_limits(&hourly_limit(ip(1), 3), 0).is_allowed);
        assert!(limiter.check_limits(&hourly_limit(ip(2), 3), 0).is_allowed);
    }

    #[test]
    fn unresolvable_clients_share_one_bucket() {
        let limiter = Limiter::default();
        assert!(
            limiter
                .check_limits(&hourly_limit(Bucket::AnonymousUnknownIp, 1), 0)
                .is_allowed
        );
        assert!(
            !limiter
                .check_limits(&hourly_limit(Bucket::AnonymousUnknownIp, 1), 0)
                .is_allowed
        );
    }

    #[test]
    fn reset_points_at_the_end_of_the_current_window() {
        let limiter = Limiter::default();
        assert_eq!(
            limiter
                .check_limits(&hourly_limit(ip(1), 3), 0)
                .sustained
                .reset_at,
            SECONDS_PER_HOUR
        );
        assert_eq!(
            limiter
                .check_limits(&hourly_limit(ip(1), 3), SECONDS_PER_HOUR + 59)
                .sustained
                .reset_at,
            2 * SECONDS_PER_HOUR
        );
    }

    #[test]
    fn a_per_second_refusal_does_not_consume_the_sustained_allowance() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            assert!(limiter.check_limits(&user_limits(1, 100, 2), 0).is_allowed);
        }
        let refused = limiter.check_limits(&user_limits(1, 100, 2), 0);
        assert!(!refused.is_allowed);
        assert_eq!(refused.sustained.remaining_count, 98);
    }

    #[test]
    fn the_per_second_window_reopens_a_second_later() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            limiter.check_limits(&user_limits(1, 100, 2), 0);
        }
        assert!(!limiter.check_limits(&user_limits(1, 100, 2), 0).is_allowed);
        assert!(limiter.check_limits(&user_limits(1, 100, 2), 1).is_allowed);
    }

    #[test]
    fn the_refused_decision_names_the_limit_that_refused() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            limiter.check_limits(&user_limits(1, 100, 2), 0);
        }
        let refused = limiter.check_limits(&user_limits(1, 100, 2), 0);
        let hit = refused.refused.expect("a refusing limit");
        assert_eq!(hit.limit, 2);
        assert_eq!(hit.reset_at, 1);
    }

    #[test]
    fn two_api_keys_belonging_to_one_user_share_a_window() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            assert!(limiter.check_limits(&user_limits(1, 2, 100), 0).is_allowed);
        }
        assert!(!limiter.check_limits(&user_limits(1, 2, 100), 0).is_allowed);
    }

    #[test]
    fn a_fresh_api_key_does_not_reset_an_exhausted_users_window() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            limiter.check_limits(&user_limits(1, 2, 100), 0);
        }
        let after_rotation = limiter.check_limits(&user_limits(1, 2, 100), 0);
        assert!(!after_rotation.is_allowed);
        assert_eq!(after_rotation.sustained.remaining_count, 0);
    }

    #[test]
    fn an_ip_refusal_does_not_consume_either_user_allowance() {
        let limiter = Limiter::default();
        let address = IpAddr::from([192, 0, 2, 9]);
        let set = |user| {
            vec![
                RequestLimit {
                    bucket: Bucket::UserHourly(user),
                    limit: 100,
                    window_seconds: SECONDS_PER_HOUR,
                },
                RequestLimit {
                    bucket: Bucket::UserPerSecond(user),
                    limit: 50,
                    window_seconds: 1,
                },
                RequestLimit {
                    bucket: Bucket::UserIp(address),
                    limit: 2,
                    window_seconds: SECONDS_PER_HOUR,
                },
            ]
        };
        for _ in 0..2 {
            assert!(limiter.check_limits(&set(1), 0).is_allowed);
        }
        let refused = limiter.check_limits(&set(1), 0);
        assert!(!refused.is_allowed);
        assert_eq!(refused.sustained.remaining_count, 98);
    }

    #[test]
    fn capped_users_on_one_ip_exhaust_a_shared_request_limit_together() {
        let limiter = Limiter::default();
        let address = IpAddr::from([192, 0, 2, 9]);
        let capped = |user| {
            vec![
                RequestLimit {
                    bucket: Bucket::UserHourly(user),
                    limit: 100,
                    window_seconds: SECONDS_PER_HOUR,
                },
                RequestLimit {
                    bucket: Bucket::UserIp(address),
                    limit: 2,
                    window_seconds: SECONDS_PER_HOUR,
                },
            ]
        };
        assert!(limiter.check_limits(&capped(1), 0).is_allowed);
        assert!(limiter.check_limits(&capped(2), 0).is_allowed);
        assert!(!limiter.check_limits(&capped(3), 0).is_allowed);
    }

    #[test]
    fn an_uncapped_user_is_untouched_by_an_exhausted_ip() {
        let limiter = Limiter::default();
        let address = IpAddr::from([192, 0, 2, 9]);
        let capped = vec![
            RequestLimit {
                bucket: Bucket::UserHourly(1),
                limit: 100,
                window_seconds: SECONDS_PER_HOUR,
            },
            RequestLimit {
                bucket: Bucket::UserIp(address),
                limit: 1,
                window_seconds: SECONDS_PER_HOUR,
            },
        ];
        let uncapped = vec![RequestLimit {
            bucket: Bucket::UserHourly(2),
            limit: 100,
            window_seconds: SECONDS_PER_HOUR,
        }];
        assert!(limiter.check_limits(&capped, 0).is_allowed);
        assert!(!limiter.check_limits(&capped, 0).is_allowed);
        assert!(limiter.check_limits(&uncapped, 0).is_allowed);
    }

    #[test]
    fn the_sweep_drops_expired_windows_of_every_length() {
        let limiter = Limiter::default();
        limiter.check_limits(&user_limits(1, 100, 2), 0);
        limiter.check_limits(&hourly_limit(ip(1), 3), 0);
        assert_eq!(limiter.window_count(), 3);
        limiter.remove_expired_windows(2);
        assert_eq!(limiter.window_count(), 2);
        limiter.remove_expired_windows(SECONDS_PER_HOUR);
        assert_eq!(limiter.window_count(), 0);
    }

    #[test]
    fn rotating_slash_64s_inside_one_slash_48_runs_out_at_the_block_request_limit() {
        let limiter = Limiter::default();
        let from = |subnet: u16| {
            request_limits_for_client(
                None,
                Some(IpAddr::V6(Ipv6Addr::new(
                    0x2001, 0xdb8, 1, subnet, 0, 0, 0, 1,
                ))),
                1,
            )
        };
        for subnet in 0..10 {
            assert!(limiter.check_limits(&from(subnet), 0).is_allowed);
        }
        let refused = limiter.check_limits(&from(10), 0);
        assert!(!refused.is_allowed);
        assert_eq!(refused.refused.expect("a refusing limit").limit, 10);
        assert_eq!(
            (refused.reported.limit, refused.reported.remaining_count),
            (10, 0)
        );
    }

    #[test]
    fn rotating_addresses_inside_one_slash_64_runs_out_at_the_visitor_request_limit() {
        let limiter = Limiter::default();
        let from = |host: u16| {
            visitor_request_limits(IpAddr::V6(Ipv6Addr::new(
                0x2001, 0xdb8, 1, 2, 0, 0, 0, host,
            )))
        };
        let ceiling = u16::try_from(VISITOR_HOURLY_REQUEST_LIMIT).expect("the ceiling fits a u16");
        for host in 0..ceiling {
            assert!(limiter.check_limits(&from(host), 0).is_allowed);
        }
        let refused = limiter.check_limits(&from(ceiling), 0);
        assert!(!refused.is_allowed);
        assert_eq!(
            (refused.reported.limit, refused.reported.remaining_count),
            (VISITOR_HOURLY_REQUEST_LIMIT, 0)
        );
    }

    #[test]
    fn refused_requests_from_new_slash_64s_add_nothing_to_the_map() {
        let limiter = Limiter::default();
        let from = |subnet: u16| {
            request_limits_for_client(
                None,
                Some(IpAddr::V6(Ipv6Addr::new(
                    0x2001, 0xdb8, 1, subnet, 0, 0, 0, 1,
                ))),
                1,
            )
        };
        for subnet in 0..10 {
            assert!(limiter.check_limits(&from(subnet), 0).is_allowed);
        }
        assert_eq!(limiter.window_count(), 11);
        for subnet in 10..100 {
            assert!(!limiter.check_limits(&from(subnet), 0).is_allowed);
        }
        assert_eq!(limiter.window_count(), 11);
    }

    #[test]
    fn the_reported_limit_is_the_hourly_one_closest_to_running_out() {
        let limiter = Limiter::default();
        let limits = request_limits_for_client(Some(client(Some(3))), "192.0.2.7".parse().ok(), 60);
        let outcome = limiter.check_limits(&limits, 0);
        assert_eq!(
            (outcome.reported.limit, outcome.reported.remaining_count),
            (3, 2)
        );
    }

    #[test]
    fn the_per_second_limit_is_never_reported() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            limiter.check_limits(&user_limits(1, 100, 2), 0);
        }
        let refused = limiter.check_limits(&user_limits(1, 100, 2), 0);
        assert!(!refused.is_allowed);
        assert_eq!(
            (refused.reported.limit, refused.reported.remaining_count),
            (100, 98)
        );
    }

    #[test]
    fn a_sequence_of_checks_never_over_consumes_or_partially_consumes() {
        let mut rng = crate::test_support::Rng::new(9);
        for round in 0..200 {
            let limiter = Limiter::default();
            let ceiling_a = u32::try_from(rng.below(6))
                .expect("below six")
                .saturating_add(1);
            let ceiling_b = u32::try_from(rng.below(6))
                .expect("below six")
                .saturating_add(1);
            let limits = [
                RequestLimit {
                    bucket: Bucket::UserHourly(round),
                    limit: ceiling_a,
                    window_seconds: SECONDS_PER_HOUR,
                },
                RequestLimit {
                    bucket: Bucket::UserPerSecond(round),
                    limit: ceiling_b,
                    window_seconds: SECONDS_PER_HOUR,
                },
            ];
            let mut allowed = 0u32;
            for _ in 0..20 {
                let outcome = limiter.check_limits(&limits, 10);
                if let Some(refused) = outcome.refused {
                    assert!(!outcome.is_allowed);
                    assert_eq!(refused.remaining_count, 0);
                } else {
                    assert!(outcome.is_allowed);
                    allowed += 1;
                }
                assert_eq!(
                    outcome.sustained.remaining_count,
                    ceiling_a - allowed,
                    "round {round}: a refusal consumed the sustained window"
                );
            }
            assert_eq!(allowed, ceiling_a.min(ceiling_b), "round {round}");
            assert_eq!(
                limiter.check_limits(&limits[1..], 10).is_allowed,
                ceiling_b > allowed,
                "round {round}: a refusal consumed the burst window"
            );
        }
    }

    #[test]
    fn a_full_map_of_live_windows_is_flushed_at_the_request_limit_pinned_not_endorsed() {
        let mut windows = full_map(1_001);
        Limiter::evict_to_max_count(&mut windows, 1_000);
        assert!(windows.is_empty());
        let mut below = full_map(1_001);
        below.remove(&Bucket::UserHourly(0));
        Limiter::evict_to_max_count(&mut below, 1_000);
        assert_eq!(below.len(), RATE_LIMIT_MAX_WINDOW_COUNT - 1);
    }

    #[test]
    fn check_all_bounds_the_map_before_tracking_a_new_bucket() {
        let limiter = Limiter {
            windows: Mutex::new(full_map(1_001)),
        };
        limiter.check_limits(
            &[RequestLimit {
                bucket: Bucket::UserHourly(-1),
                limit: 5,
                window_seconds: SECONDS_PER_HOUR,
            }],
            1_000,
        );
        assert_eq!(limiter.window_count(), 1);
    }

    #[test]
    fn expired_windows_are_dropped_before_the_map_is_flushed() {
        let mut windows = full_map(1_001);
        windows.insert(
            Bucket::UserHourly(-1),
            Window {
                expires_at: 9_000,
                request_count: 1,
            },
        );
        Limiter::evict_to_max_count(&mut windows, 5_000);
        assert_eq!(windows.len(), 1);
        assert!(windows.contains_key(&Bucket::UserHourly(-1)));
    }

    #[test]
    fn a_full_map_drops_per_ip_windows_before_users_and_blocks() {
        let mut windows = visitor_map(1_001);
        let kept = [
            Bucket::UserHourly(7),
            Bucket::UserPerSecond(7),
            Bucket::AnonymousIpv6Block("2001:db8:5::".parse().expect("an address")),
            Bucket::VisitorIpv6Block("2001:db8:6::".parse().expect("an address")),
            Bucket::AnonymousUnknownIp,
            Bucket::McpHourly,
            Bucket::McpPerSecond,
            Bucket::McpIpv6Block("2001:db8:7::".parse().expect("an address")),
            Bucket::McpUnknownIp,
        ];
        for bucket in kept {
            windows.insert(
                bucket,
                Window {
                    expires_at: 1_001,
                    request_count: 3,
                },
            );
        }
        for bucket in [
            Bucket::AnonymousIp("192.0.2.1".parse().expect("an address")),
            Bucket::UserIp("192.0.2.2".parse().expect("an address")),
            Bucket::McpIp("192.0.2.3".parse().expect("an address")),
        ] {
            windows.insert(
                bucket,
                Window {
                    expires_at: 1_001,
                    request_count: 1,
                },
            );
        }
        Limiter::evict_to_max_count(&mut windows, 1_000);
        assert_eq!(windows.len(), kept.len());
        for bucket in kept {
            assert_eq!(
                windows.get(&bucket).map(|window| window.request_count),
                Some(3),
                "{bucket:?}"
            );
        }
    }

    #[test]
    fn an_mcp_per_second_refusal_names_its_bucket_and_spends_no_hourly_allowance() {
        let limiter = Limiter::default();
        let limits = mcp_request_limits_for(
            None,
            McpRequestLimits {
                hourly_request_limit: 3,
                per_second_request_limit: 1,
                hourly_ip_request_limit: 100,
            },
        );
        let first = limiter.check_limits(&limits, 0);
        assert!(first.is_allowed);
        assert_eq!(first.refused_bucket, None);
        let refused = limiter.check_limits(&limits, 0);
        assert!(!refused.is_allowed);
        assert_eq!(refused.refused_bucket, Some(Bucket::McpPerSecond));
        assert_eq!(refused.sustained.remaining_count, 2);
        assert!(limiter.check_limits(&limits, 1).is_allowed);
    }

    #[test]
    fn the_mcp_hourly_total_refuses_across_addresses() {
        let limiter = Limiter::default();
        let mcp = McpRequestLimits {
            hourly_request_limit: 2,
            per_second_request_limit: 100,
            hourly_ip_request_limit: 100,
        };
        for last in [1, 2] {
            let address = IpAddr::from([203, 0, 113, last]);
            assert!(
                limiter
                    .check_limits(&mcp_request_limits_for(Some(address), mcp), 0)
                    .is_allowed
            );
        }
        let third = limiter.check_limits(
            &mcp_request_limits_for(Some(IpAddr::from([203, 0, 113, 3])), mcp),
            0,
        );
        assert_eq!(third.refused_bucket, Some(Bucket::McpHourly));
    }

    #[test]
    fn filling_the_map_does_not_reset_a_capped_slash_48() {
        let mut windows = visitor_map(SECONDS_PER_HOUR);
        windows.insert(
            Bucket::VisitorIpv6Block("2001:db8:5::".parse().expect("an address")),
            Window {
                expires_at: SECONDS_PER_HOUR,
                request_count: VISITOR_HOURLY_REQUEST_LIMIT * IPV6_BLOCK_MULTIPLIER,
            },
        );
        let limiter = Limiter {
            windows: Mutex::new(windows),
        };
        let outcome = limiter.check_limits(
            &visitor_request_limits("2001:db8:5:9::1".parse().expect("an address")),
            0,
        );
        assert!(!outcome.is_allowed);
    }

    #[test]
    fn a_sweep_drops_only_expired_windows() {
        let limiter = Limiter::default();
        limiter.check_limits(
            &[RequestLimit {
                bucket: Bucket::UserHourly(1),
                limit: 5,
                window_seconds: 10,
            }],
            100,
        );
        limiter.check_limits(
            &[RequestLimit {
                bucket: Bucket::UserHourly(2),
                limit: 5,
                window_seconds: 1_000,
            }],
            100,
        );
        limiter.remove_expired_windows(150);
        assert_eq!(limiter.window_count(), 1);
    }
}
