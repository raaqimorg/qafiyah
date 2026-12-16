use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use crate::rate_limit::buckets::{Bucket, Limit};

pub const RATE_LIMIT_MAX_TRACKED: usize = 500_000;

#[derive(Clone, Copy, Debug)]
pub struct Outcome {
    pub allowed: bool,
    pub sustained: Decision,
    pub reported: Decision,
    pub refused: Option<Decision>,
    pub refused_by: Option<Bucket>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Decision {
    pub allowed: bool,
    pub limit: u32,
    pub remaining: u32,
    pub reset: i64,
}

struct Window {
    expires: i64,
    count: u32,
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

    fn bound(windows: &mut HashMap<Bucket, Window>, now: i64) {
        if windows.len() < RATE_LIMIT_MAX_TRACKED {
            return;
        }
        windows.retain(|_, window| now < window.expires);
        if windows.len() >= RATE_LIMIT_MAX_TRACKED {
            windows.retain(|bucket, _| !bucket.is_per_address());
        }
        if windows.len() >= RATE_LIMIT_MAX_TRACKED {
            windows.clear();
        }
    }

    #[expect(
        clippy::expect_used,
        reason = "limits always carries the sustained limit as its first entry"
    )]
    pub fn check_all(&self, limits: &[Limit], now: i64) -> Outcome {
        let mut windows = self.windows();
        Self::bound(&mut windows, now);

        let current: Vec<(i64, u32)> = limits
            .iter()
            .map(|limit| {
                let expires = now
                    .div_euclid(limit.window)
                    .saturating_add(1)
                    .saturating_mul(limit.window);
                match windows.get(&limit.bucket) {
                    Some(window) if window.expires >= expires => (window.expires, window.count),
                    _ => (expires, 0),
                }
            })
            .collect();
        let allowed = limits
            .iter()
            .zip(&current)
            .all(|(limit, &(_, count))| count < limit.ceiling);

        let decisions: Vec<Decision> = limits
            .iter()
            .zip(current)
            .map(|(limit, (expires, count))| {
                let used = if allowed {
                    let used = count.saturating_add(1);
                    windows.insert(
                        limit.bucket,
                        Window {
                            expires,
                            count: used,
                        },
                    );
                    used
                } else {
                    count
                };
                Decision {
                    allowed: count < limit.ceiling,
                    limit: limit.ceiling,
                    remaining: limit.ceiling.saturating_sub(used),
                    reset: expires,
                }
            })
            .collect();

        let sustained = decisions
            .first()
            .copied()
            .expect("limits always carries the sustained limit as its first entry");
        let sustained_window = limits.first().map(|limit| limit.window);
        let reported = limits
            .iter()
            .zip(&decisions)
            .filter(|(limit, _)| Some(limit.window) == sustained_window)
            .map(|(_, decision)| *decision)
            .min_by_key(|decision| decision.remaining)
            .unwrap_or(sustained);
        let refusal = limits
            .iter()
            .zip(decisions)
            .find(|(_, decision)| !decision.allowed);
        Outcome {
            allowed,
            sustained,
            reported,
            refused: refusal.map(|(_, decision)| decision),
            refused_by: refusal.map(|(limit, _)| limit.bucket),
        }
    }

    pub fn sweep(&self, now: i64) {
        self.windows().retain(|_, window| now < window.expires);
    }

    pub fn tracked(&self) -> usize {
        self.windows().len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::{IpAddr, Ipv6Addr};

    use crate::accounts::api_keys::types::Caller;
    use crate::rate_limit::buckets::{
        IPV6_BLOCK_MULTIPLIER, KEY_LOOKUP_REQUESTS, McpLimits, VISITOR_REQUESTS, WINDOW_SECONDS,
        key_lookup_limits, limits_for, mcp_limits, visitor_limits,
    };

    const HOUR: i64 = 3_600;

    fn ip(last: u8) -> Bucket {
        Bucket::Ip(IpAddr::from([192, 0, 2, last]))
    }

    fn one(bucket: Bucket, ceiling: u32) -> Vec<Limit> {
        vec![Limit {
            bucket,
            ceiling,
            window: HOUR,
        }]
    }

    fn keyed(user: i64, sustained: u32, burst: u32) -> Vec<Limit> {
        vec![
            Limit {
                bucket: Bucket::User(user),
                ceiling: sustained,
                window: HOUR,
            },
            Limit {
                bucket: Bucket::UserBurst(user),
                ceiling: burst,
                window: 1,
            },
        ]
    }

    fn caller(ip_ceiling: Option<u32>) -> Caller {
        Caller {
            key_id: 7,
            user_id: 1,
            requests: 500,
            burst: 10,
            ip_ceiling,
        }
    }

    fn full_map(expires: i64) -> HashMap<Bucket, Window> {
        (0..RATE_LIMIT_MAX_TRACKED)
            .map(|i| {
                (
                    Bucket::User(i64::try_from(i).expect("fits i64")),
                    Window { expires, count: 1 },
                )
            })
            .collect()
    }

    fn visitor_map(expires: i64) -> HashMap<Bucket, Window> {
        (0..RATE_LIMIT_MAX_TRACKED)
            .map(|i| {
                let prefix = u128::try_from(i).expect("fits u128") << 64;
                (
                    Bucket::Visitor(IpAddr::V6(Ipv6Addr::from(prefix))),
                    Window { expires, count: 1 },
                )
            })
            .collect()
    }

    #[test]
    fn the_first_request_in_a_window_is_allowed() {
        let limiter = Limiter::default();
        let outcome = limiter.check_all(&one(ip(1), 3), 0);
        assert!(outcome.allowed);
        assert_eq!(outcome.sustained.limit, 3);
        assert_eq!(outcome.sustained.remaining, 2);
    }

    #[test]
    fn a_bucket_is_refused_once_it_passes_its_ceiling() {
        let limiter = Limiter::default();
        for _ in 0..3 {
            assert!(limiter.check_all(&one(ip(1), 3), 0).allowed);
        }
        let outcome = limiter.check_all(&one(ip(1), 3), 0);
        assert!(!outcome.allowed);
        assert_eq!(outcome.sustained.remaining, 0);
    }

    #[test]
    fn a_new_window_resets_the_count() {
        let limiter = Limiter::default();
        for _ in 0..3 {
            limiter.check_all(&one(ip(1), 3), 0);
        }
        assert!(!limiter.check_all(&one(ip(1), 3), HOUR - 1).allowed);
        assert!(limiter.check_all(&one(ip(1), 3), HOUR).allowed);
    }

    #[test]
    fn uncached_key_lookups_stop_at_the_address_budget() {
        let limiter = Limiter::default();
        let address = Some(IpAddr::from([192, 0, 2, 7]));
        for _ in 0..KEY_LOOKUP_REQUESTS {
            assert!(limiter.check_all(&key_lookup_limits(address), 0).allowed);
        }
        assert!(!limiter.check_all(&key_lookup_limits(address), 0).allowed);
        let other = Some(IpAddr::from([192, 0, 2, 8]));
        assert!(limiter.check_all(&key_lookup_limits(other), 0).allowed);
    }

    #[test]
    fn a_late_request_counts_against_the_newer_window_instead_of_replacing_it() {
        let limiter = Limiter::default();
        let limits = one(ip(1), 2);
        assert!(limiter.check_all(&limits, HOUR).allowed);
        assert!(limiter.check_all(&limits, HOUR - 1).allowed);
        let refused = limiter.check_all(&limits, HOUR);
        assert!(!refused.allowed);
        assert_eq!(refused.sustained.reset, 2 * HOUR);
    }

    #[test]
    fn two_buckets_do_not_share_a_window() {
        let limiter = Limiter::default();
        for _ in 0..3 {
            limiter.check_all(&one(ip(1), 3), 0);
        }
        assert!(!limiter.check_all(&one(ip(1), 3), 0).allowed);
        assert!(limiter.check_all(&one(ip(2), 3), 0).allowed);
    }

    #[test]
    fn unresolvable_callers_share_one_bucket() {
        let limiter = Limiter::default();
        assert!(limiter.check_all(&one(Bucket::Unknown, 1), 0).allowed);
        assert!(!limiter.check_all(&one(Bucket::Unknown, 1), 0).allowed);
    }

    #[test]
    fn reset_points_at_the_end_of_the_current_window() {
        let limiter = Limiter::default();
        assert_eq!(limiter.check_all(&one(ip(1), 3), 0).sustained.reset, HOUR);
        assert_eq!(
            limiter.check_all(&one(ip(1), 3), HOUR + 59).sustained.reset,
            2 * HOUR
        );
    }

    #[test]
    fn a_burst_refusal_does_not_consume_the_sustained_allowance() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            assert!(limiter.check_all(&keyed(1, 100, 2), 0).allowed);
        }
        let refused = limiter.check_all(&keyed(1, 100, 2), 0);
        assert!(!refused.allowed);
        assert_eq!(refused.sustained.remaining, 98);
    }

    #[test]
    fn the_burst_window_reopens_a_second_later() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            limiter.check_all(&keyed(1, 100, 2), 0);
        }
        assert!(!limiter.check_all(&keyed(1, 100, 2), 0).allowed);
        assert!(limiter.check_all(&keyed(1, 100, 2), 1).allowed);
    }

    #[test]
    fn the_refused_decision_names_the_limit_that_refused() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            limiter.check_all(&keyed(1, 100, 2), 0);
        }
        let refused = limiter.check_all(&keyed(1, 100, 2), 0);
        let hit = refused.refused.expect("a refusing limit");
        assert_eq!(hit.limit, 2);
        assert_eq!(hit.reset, 1);
    }

    #[test]
    fn two_keys_belonging_to_one_user_share_a_window() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            assert!(limiter.check_all(&keyed(1, 2, 100), 0).allowed);
        }
        assert!(!limiter.check_all(&keyed(1, 2, 100), 0).allowed);
    }

    #[test]
    fn a_fresh_key_does_not_reset_an_exhausted_users_window() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            limiter.check_all(&keyed(1, 2, 100), 0);
        }
        let after_rotation = limiter.check_all(&keyed(1, 2, 100), 0);
        assert!(!after_rotation.allowed);
        assert_eq!(after_rotation.sustained.remaining, 0);
    }

    #[test]
    fn an_address_refusal_does_not_consume_either_user_allowance() {
        let limiter = Limiter::default();
        let address = IpAddr::from([192, 0, 2, 9]);
        let set = |user| {
            vec![
                Limit {
                    bucket: Bucket::User(user),
                    ceiling: 100,
                    window: HOUR,
                },
                Limit {
                    bucket: Bucket::UserBurst(user),
                    ceiling: 50,
                    window: 1,
                },
                Limit {
                    bucket: Bucket::KeyedIp(address),
                    ceiling: 2,
                    window: HOUR,
                },
            ]
        };
        for _ in 0..2 {
            assert!(limiter.check_all(&set(1), 0).allowed);
        }
        let refused = limiter.check_all(&set(1), 0);
        assert!(!refused.allowed);
        assert_eq!(refused.sustained.remaining, 98);
    }

    #[test]
    fn capped_users_on_one_address_exhaust_a_shared_ceiling_together() {
        let limiter = Limiter::default();
        let address = IpAddr::from([192, 0, 2, 9]);
        let capped = |user| {
            vec![
                Limit {
                    bucket: Bucket::User(user),
                    ceiling: 100,
                    window: HOUR,
                },
                Limit {
                    bucket: Bucket::KeyedIp(address),
                    ceiling: 2,
                    window: HOUR,
                },
            ]
        };
        assert!(limiter.check_all(&capped(1), 0).allowed);
        assert!(limiter.check_all(&capped(2), 0).allowed);
        assert!(!limiter.check_all(&capped(3), 0).allowed);
    }

    #[test]
    fn an_uncapped_user_is_untouched_by_an_exhausted_address() {
        let limiter = Limiter::default();
        let address = IpAddr::from([192, 0, 2, 9]);
        let capped = vec![
            Limit {
                bucket: Bucket::User(1),
                ceiling: 100,
                window: HOUR,
            },
            Limit {
                bucket: Bucket::KeyedIp(address),
                ceiling: 1,
                window: HOUR,
            },
        ];
        let uncapped = vec![Limit {
            bucket: Bucket::User(2),
            ceiling: 100,
            window: HOUR,
        }];
        assert!(limiter.check_all(&capped, 0).allowed);
        assert!(!limiter.check_all(&capped, 0).allowed);
        assert!(limiter.check_all(&uncapped, 0).allowed);
    }

    #[test]
    fn the_sweep_drops_expired_windows_of_every_length() {
        let limiter = Limiter::default();
        limiter.check_all(&keyed(1, 100, 2), 0);
        limiter.check_all(&one(ip(1), 3), 0);
        assert_eq!(limiter.tracked(), 3);
        limiter.sweep(2);
        assert_eq!(limiter.tracked(), 2);
        limiter.sweep(HOUR);
        assert_eq!(limiter.tracked(), 0);
    }

    #[test]
    fn rotating_slash_64s_inside_one_slash_48_runs_out_at_the_block_ceiling() {
        let limiter = Limiter::default();
        let from = |subnet: u16| {
            limits_for(
                None,
                Some(IpAddr::V6(Ipv6Addr::new(
                    0x2001, 0xdb8, 1, subnet, 0, 0, 0, 1,
                ))),
                1,
            )
        };
        for subnet in 0..10 {
            assert!(limiter.check_all(&from(subnet), 0).allowed);
        }
        let refused = limiter.check_all(&from(10), 0);
        assert!(!refused.allowed);
        assert_eq!(refused.refused.expect("a refusing limit").limit, 10);
        assert_eq!(
            (refused.reported.limit, refused.reported.remaining),
            (10, 0)
        );
    }

    #[test]
    fn rotating_addresses_inside_one_slash_64_runs_out_at_the_visitor_ceiling() {
        let limiter = Limiter::default();
        let from = |host: u16| {
            visitor_limits(IpAddr::V6(Ipv6Addr::new(
                0x2001, 0xdb8, 1, 2, 0, 0, 0, host,
            )))
        };
        let ceiling = u16::try_from(VISITOR_REQUESTS).expect("the ceiling fits a u16");
        for host in 0..ceiling {
            assert!(limiter.check_all(&from(host), 0).allowed);
        }
        let refused = limiter.check_all(&from(ceiling), 0);
        assert!(!refused.allowed);
        assert_eq!(
            (refused.reported.limit, refused.reported.remaining),
            (VISITOR_REQUESTS, 0)
        );
    }

    #[test]
    fn refused_requests_from_new_slash_64s_add_nothing_to_the_map() {
        let limiter = Limiter::default();
        let from = |subnet: u16| {
            limits_for(
                None,
                Some(IpAddr::V6(Ipv6Addr::new(
                    0x2001, 0xdb8, 1, subnet, 0, 0, 0, 1,
                ))),
                1,
            )
        };
        for subnet in 0..10 {
            assert!(limiter.check_all(&from(subnet), 0).allowed);
        }
        assert_eq!(limiter.tracked(), 11);
        for subnet in 10..100 {
            assert!(!limiter.check_all(&from(subnet), 0).allowed);
        }
        assert_eq!(limiter.tracked(), 11);
    }

    #[test]
    fn the_reported_limit_is_the_hourly_one_closest_to_running_out() {
        let limiter = Limiter::default();
        let limits = limits_for(Some(caller(Some(3))), "192.0.2.7".parse().ok(), 60);
        let outcome = limiter.check_all(&limits, 0);
        assert_eq!((outcome.reported.limit, outcome.reported.remaining), (3, 2));
    }

    #[test]
    fn the_burst_limit_is_never_reported() {
        let limiter = Limiter::default();
        for _ in 0..2 {
            limiter.check_all(&keyed(1, 100, 2), 0);
        }
        let refused = limiter.check_all(&keyed(1, 100, 2), 0);
        assert!(!refused.allowed);
        assert_eq!(
            (refused.reported.limit, refused.reported.remaining),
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
                Limit {
                    bucket: Bucket::User(round),
                    ceiling: ceiling_a,
                    window: WINDOW_SECONDS,
                },
                Limit {
                    bucket: Bucket::UserBurst(round),
                    ceiling: ceiling_b,
                    window: WINDOW_SECONDS,
                },
            ];
            let mut allowed = 0u32;
            for _ in 0..20 {
                let outcome = limiter.check_all(&limits, 10);
                if let Some(refused) = outcome.refused {
                    assert!(!outcome.allowed);
                    assert_eq!(refused.remaining, 0);
                } else {
                    assert!(outcome.allowed);
                    allowed += 1;
                }
                assert_eq!(
                    outcome.sustained.remaining,
                    ceiling_a - allowed,
                    "round {round}: a refusal consumed the sustained window"
                );
            }
            assert_eq!(allowed, ceiling_a.min(ceiling_b), "round {round}");
            assert_eq!(
                limiter.check_all(&limits[1..], 10).allowed,
                ceiling_b > allowed,
                "round {round}: a refusal consumed the burst window"
            );
        }
    }

    #[test]
    fn a_full_map_of_live_windows_is_flushed_at_the_ceiling_pinned_not_endorsed() {
        let mut windows = full_map(1_001);
        Limiter::bound(&mut windows, 1_000);
        assert!(windows.is_empty());
        let mut below = full_map(1_001);
        below.remove(&Bucket::User(0));
        Limiter::bound(&mut below, 1_000);
        assert_eq!(below.len(), RATE_LIMIT_MAX_TRACKED - 1);
    }

    #[test]
    fn check_all_bounds_the_map_before_tracking_a_new_bucket() {
        let limiter = Limiter {
            windows: Mutex::new(full_map(1_001)),
        };
        limiter.check_all(
            &[Limit {
                bucket: Bucket::User(-1),
                ceiling: 5,
                window: WINDOW_SECONDS,
            }],
            1_000,
        );
        assert_eq!(limiter.tracked(), 1);
    }

    #[test]
    fn expired_windows_are_dropped_before_the_map_is_flushed() {
        let mut windows = full_map(1_001);
        windows.insert(
            Bucket::User(-1),
            Window {
                expires: 9_000,
                count: 1,
            },
        );
        Limiter::bound(&mut windows, 5_000);
        assert_eq!(windows.len(), 1);
        assert!(windows.contains_key(&Bucket::User(-1)));
    }

    #[test]
    fn a_full_map_drops_per_address_windows_before_users_and_blocks() {
        let mut windows = visitor_map(1_001);
        let kept = [
            Bucket::User(7),
            Bucket::UserBurst(7),
            Bucket::Ipv6Block("2001:db8:5::".parse().expect("an address")),
            Bucket::VisitorBlock("2001:db8:6::".parse().expect("an address")),
            Bucket::Unknown,
            Bucket::McpTotal,
            Bucket::McpBurst,
            Bucket::McpBlock("2001:db8:7::".parse().expect("an address")),
            Bucket::McpUnknown,
        ];
        for bucket in kept {
            windows.insert(
                bucket,
                Window {
                    expires: 1_001,
                    count: 3,
                },
            );
        }
        for bucket in [
            Bucket::Ip("192.0.2.1".parse().expect("an address")),
            Bucket::KeyedIp("192.0.2.2".parse().expect("an address")),
            Bucket::McpIp("192.0.2.3".parse().expect("an address")),
        ] {
            windows.insert(
                bucket,
                Window {
                    expires: 1_001,
                    count: 1,
                },
            );
        }
        Limiter::bound(&mut windows, 1_000);
        assert_eq!(windows.len(), kept.len());
        for bucket in kept {
            assert_eq!(
                windows.get(&bucket).map(|window| window.count),
                Some(3),
                "{bucket:?}"
            );
        }
    }

    #[test]
    fn an_mcp_burst_refusal_names_its_bucket_and_spends_no_hourly_allowance() {
        let limiter = Limiter::default();
        let limits = mcp_limits(
            None,
            McpLimits {
                requests: 3,
                burst: 1,
                address_requests: 100,
            },
        );
        let first = limiter.check_all(&limits, 0);
        assert!(first.allowed);
        assert_eq!(first.refused_by, None);
        let refused = limiter.check_all(&limits, 0);
        assert!(!refused.allowed);
        assert_eq!(refused.refused_by, Some(Bucket::McpBurst));
        assert_eq!(refused.sustained.remaining, 2);
        assert!(limiter.check_all(&limits, 1).allowed);
    }

    #[test]
    fn the_mcp_hourly_total_refuses_across_addresses() {
        let limiter = Limiter::default();
        let mcp = McpLimits {
            requests: 2,
            burst: 100,
            address_requests: 100,
        };
        for last in [1, 2] {
            let address = IpAddr::from([203, 0, 113, last]);
            assert!(
                limiter
                    .check_all(&mcp_limits(Some(address), mcp), 0)
                    .allowed
            );
        }
        let third = limiter.check_all(&mcp_limits(Some(IpAddr::from([203, 0, 113, 3])), mcp), 0);
        assert_eq!(third.refused_by, Some(Bucket::McpTotal));
    }

    #[test]
    fn filling_the_map_does_not_reset_a_capped_slash_48() {
        let mut windows = visitor_map(WINDOW_SECONDS);
        windows.insert(
            Bucket::VisitorBlock("2001:db8:5::".parse().expect("an address")),
            Window {
                expires: WINDOW_SECONDS,
                count: VISITOR_REQUESTS * IPV6_BLOCK_MULTIPLIER,
            },
        );
        let limiter = Limiter {
            windows: Mutex::new(windows),
        };
        let outcome = limiter.check_all(
            &visitor_limits("2001:db8:5:9::1".parse().expect("an address")),
            0,
        );
        assert!(!outcome.allowed);
    }

    #[test]
    fn a_sweep_drops_only_expired_windows() {
        let limiter = Limiter::default();
        limiter.check_all(
            &[Limit {
                bucket: Bucket::User(1),
                ceiling: 5,
                window: 10,
            }],
            100,
        );
        limiter.check_all(
            &[Limit {
                bucket: Bucket::User(2),
                ceiling: 5,
                window: 1_000,
            }],
            100,
        );
        limiter.sweep(150);
        assert_eq!(limiter.tracked(), 1);
    }
}
