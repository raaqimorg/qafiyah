use std::net::{IpAddr, Ipv6Addr};

use crate::accounts::api_keys::types::Caller;

pub const WINDOW_SECONDS: i64 = 3600;
pub const BURST_WINDOW_SECONDS: i64 = 1;
pub const IPV6_BLOCK_MULTIPLIER: u32 = 10;
pub const KEY_LOOKUP_REQUESTS: u32 = 300;
pub const VISITOR_REQUESTS: u32 = 3_600;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Bucket {
    User(i64),
    UserBurst(i64),
    KeyedIp(IpAddr),
    KeyedBlock(Ipv6Addr),
    KeyLookup(IpAddr),
    KeyLookupBlock(Ipv6Addr),
    KeyLookupUnknown,
    Ip(IpAddr),
    Ipv6Block(Ipv6Addr),
    Visitor(IpAddr),
    VisitorBlock(Ipv6Addr),
    Unknown,
    McpTotal,
    McpBurst,
    McpIp(IpAddr),
    McpBlock(Ipv6Addr),
    McpUnknown,
}

impl Bucket {
    pub(super) fn is_per_address(self) -> bool {
        matches!(
            self,
            Self::Ip(_) | Self::KeyedIp(_) | Self::KeyLookup(_) | Self::Visitor(_) | Self::McpIp(_)
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct McpLimits {
    pub requests: u32,
    pub burst: u32,
    pub address_requests: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct Limit {
    pub bucket: Bucket,
    pub ceiling: u32,
    pub window: i64,
}

pub(super) fn bucket_address(address: IpAddr) -> IpAddr {
    match address.to_canonical() {
        IpAddr::V4(v4) => IpAddr::V4(v4),
        IpAddr::V6(v6) => {
            let [a, b, c, d, ..] = v6.segments();
            IpAddr::V6(Ipv6Addr::new(a, b, c, d, 0, 0, 0, 0))
        }
    }
}

pub(super) fn slash_48(address: Ipv6Addr) -> Ipv6Addr {
    let [a, b, c, ..] = address.segments();
    Ipv6Addr::new(a, b, c, 0, 0, 0, 0, 0)
}

pub(super) fn visitor_limits(address: IpAddr) -> Vec<Limit> {
    let address = bucket_address(address);
    let mut limits = vec![Limit {
        bucket: Bucket::Visitor(address),
        ceiling: VISITOR_REQUESTS,
        window: WINDOW_SECONDS,
    }];
    if let IpAddr::V6(v6) = address {
        limits.push(Limit {
            bucket: Bucket::VisitorBlock(slash_48(v6)),
            ceiling: VISITOR_REQUESTS.saturating_mul(IPV6_BLOCK_MULTIPLIER),
            window: WINDOW_SECONDS,
        });
    }
    limits
}

pub(super) fn mcp_limits(address: Option<IpAddr>, mcp: McpLimits) -> Vec<Limit> {
    let address = address.map(bucket_address);
    let mut limits = vec![
        Limit {
            bucket: Bucket::McpTotal,
            ceiling: mcp.requests,
            window: WINDOW_SECONDS,
        },
        Limit {
            bucket: Bucket::McpBurst,
            ceiling: mcp.burst,
            window: BURST_WINDOW_SECONDS,
        },
        Limit {
            bucket: address.map_or(Bucket::McpUnknown, Bucket::McpIp),
            ceiling: mcp.address_requests,
            window: WINDOW_SECONDS,
        },
    ];
    if let Some(IpAddr::V6(v6)) = address {
        limits.push(Limit {
            bucket: Bucket::McpBlock(slash_48(v6)),
            ceiling: mcp.address_requests.saturating_mul(IPV6_BLOCK_MULTIPLIER),
            window: WINDOW_SECONDS,
        });
    }
    limits
}

pub(super) fn mcp_limit_label(bucket: Bucket) -> &'static str {
    if bucket == Bucket::McpTotal {
        "hourly"
    } else if bucket == Bucket::McpBurst {
        "per_second"
    } else {
        "address"
    }
}

pub(super) fn limits_for(caller: Option<Caller>, address: Option<IpAddr>, anon: u32) -> Vec<Limit> {
    let address = address.map(bucket_address);
    let Some(caller) = caller else {
        let mut limits = vec![Limit {
            bucket: address.map_or(Bucket::Unknown, Bucket::Ip),
            ceiling: anon,
            window: WINDOW_SECONDS,
        }];
        if let Some(IpAddr::V6(v6)) = address {
            limits.push(Limit {
                bucket: Bucket::Ipv6Block(slash_48(v6)),
                ceiling: anon.saturating_mul(IPV6_BLOCK_MULTIPLIER),
                window: WINDOW_SECONDS,
            });
        }
        return limits;
    };

    let mut limits = vec![
        Limit {
            bucket: Bucket::User(caller.user_id),
            ceiling: caller.requests,
            window: WINDOW_SECONDS,
        },
        Limit {
            bucket: Bucket::UserBurst(caller.user_id),
            ceiling: caller.burst,
            window: BURST_WINDOW_SECONDS,
        },
    ];
    if let (Some(address), Some(ceiling)) = (address, caller.ip_ceiling) {
        limits.push(Limit {
            bucket: Bucket::KeyedIp(address),
            ceiling,
            window: WINDOW_SECONDS,
        });
        if let IpAddr::V6(v6) = address {
            limits.push(Limit {
                bucket: Bucket::KeyedBlock(slash_48(v6)),
                ceiling: ceiling.saturating_mul(IPV6_BLOCK_MULTIPLIER),
                window: WINDOW_SECONDS,
            });
        }
    }
    limits
}

pub(super) fn key_lookup_limits(address: Option<IpAddr>) -> Vec<Limit> {
    let address = address.map(bucket_address);
    let mut limits = vec![Limit {
        bucket: address.map_or(Bucket::KeyLookupUnknown, Bucket::KeyLookup),
        ceiling: KEY_LOOKUP_REQUESTS,
        window: WINDOW_SECONDS,
    }];
    if let Some(IpAddr::V6(v6)) = address {
        limits.push(Limit {
            bucket: Bucket::KeyLookupBlock(slash_48(v6)),
            ceiling: KEY_LOOKUP_REQUESTS.saturating_mul(IPV6_BLOCK_MULTIPLIER),
            window: WINDOW_SECONDS,
        });
    }
    limits
}

#[cfg(test)]
mod tests {
    use super::*;

    fn caller(ip_ceiling: Option<u32>) -> Caller {
        Caller {
            key_id: 7,
            user_id: 1,
            requests: 500,
            burst: 10,
            ip_ceiling,
        }
    }

    fn anonymous_bucket(address: &str) -> Bucket {
        limits_for(None, address.parse().ok(), 60)[0].bucket
    }

    #[test]
    fn an_unresolvable_address_omits_the_address_limit() {
        assert_eq!(limits_for(Some(caller(Some(1_500))), None, 60).len(), 2);
        let address = IpAddr::from([192, 0, 2, 1]);
        assert_eq!(
            limits_for(Some(caller(Some(1_500))), Some(address), 60).len(),
            3
        );
    }

    #[test]
    fn a_plan_without_an_address_ceiling_is_never_address_bucketed() {
        let address = IpAddr::from([192, 0, 2, 1]);
        let limits = limits_for(Some(caller(None)), Some(address), 60);
        assert_eq!(limits.len(), 2);
        assert_eq!(limits[0].bucket, Bucket::User(1));
        assert_eq!(limits[1].bucket, Bucket::UserBurst(1));
    }

    #[test]
    fn a_plans_address_ceiling_is_used_verbatim() {
        let address = IpAddr::from([192, 0, 2, 1]);
        let limits = limits_for(Some(caller(Some(1_500))), Some(address), 60);
        assert_eq!(limits[0].ceiling, 500);
        assert_eq!(limits[1].ceiling, 10);
        assert_eq!(limits[2].ceiling, 1_500);
        assert_eq!(limits[2].bucket, Bucket::KeyedIp(address));
    }

    #[test]
    fn a_keyed_ipv6_caller_also_gets_a_slash_48_ceiling() {
        let address: IpAddr = "2001:db8:1:2::9".parse().expect("an address");
        let limits = limits_for(Some(caller(Some(1_500))), Some(address), 60);
        assert_eq!(limits.len(), 4);
        assert_eq!(
            limits[3].bucket,
            Bucket::KeyedBlock("2001:db8:1::".parse().expect("an address"))
        );
        assert_eq!(limits[3].ceiling, 1_500 * IPV6_BLOCK_MULTIPLIER);
    }

    #[test]
    fn an_anonymous_caller_gets_one_address_limit() {
        let address = IpAddr::from([192, 0, 2, 1]);
        let limits = limits_for(None, Some(address), 60);
        assert_eq!(limits.len(), 1);
        assert_eq!(limits[0].ceiling, 60);
        assert_eq!(limits[0].bucket, Bucket::Ip(address));
    }

    #[test]
    fn ipv6_callers_in_one_slash_64_share_a_bucket() {
        assert_eq!(
            anonymous_bucket("2001:db8:1:2::1"),
            anonymous_bucket("2001:db8:1:2:ffff:ffff:ffff:ffff")
        );
        assert_eq!(
            anonymous_bucket("2001:db8:1:2::1"),
            Bucket::Ip("2001:db8:1:2::".parse().expect("an address"))
        );
    }

    #[test]
    fn ipv6_callers_in_different_slash_64s_do_not_share_a_bucket() {
        assert_ne!(
            anonymous_bucket("2001:db8:1:2::1"),
            anonymous_bucket("2001:db8:1:3::1")
        );
    }

    #[test]
    fn an_ipv4_mapped_address_shares_the_ipv4_bucket() {
        assert_eq!(
            anonymous_bucket("::ffff:192.0.2.7"),
            anonymous_bucket("192.0.2.7")
        );
    }

    #[test]
    fn a_keyed_callers_address_limit_is_also_bucketed_by_slash_64() {
        let limits = limits_for(
            Some(caller(Some(1_500))),
            "2001:db8:1:2::1".parse().ok(),
            60,
        );
        assert_eq!(
            limits[2].bucket,
            Bucket::KeyedIp("2001:db8:1:2::".parse().expect("an address"))
        );
    }

    #[test]
    fn an_anonymous_ipv6_caller_also_shares_ten_times_the_allowance_with_its_slash_48() {
        let limits = limits_for(None, "2001:db8:1:2::1".parse().ok(), 60);
        assert_eq!(limits.len(), 2);
        assert_eq!(
            limits[1].bucket,
            Bucket::Ipv6Block("2001:db8:1::".parse().expect("an address"))
        );
        assert_eq!(limits[1].ceiling, 600);
    }

    #[test]
    fn ipv4_and_keyed_callers_get_no_slash_48_limit() {
        assert_eq!(limits_for(None, "192.0.2.7".parse().ok(), 60).len(), 1);
        let keyed = limits_for(
            Some(caller(Some(1_500))),
            "2001:db8:1:2::1".parse().ok(),
            60,
        );
        assert!(
            keyed
                .iter()
                .all(|limit| !matches!(limit.bucket, Bucket::Ipv6Block(_)))
        );
    }

    #[test]
    fn a_website_visitor_is_bucketed_by_slash_64_and_shares_its_slash_48() {
        let limits = visitor_limits("2001:db8:1:2::1".parse().expect("an address"));
        assert_eq!(limits.len(), 2);
        assert_eq!(
            limits[0].bucket,
            Bucket::Visitor("2001:db8:1:2::".parse().expect("an address"))
        );
        assert_eq!(limits[0].ceiling, VISITOR_REQUESTS);
        assert_eq!(
            limits[1].bucket,
            Bucket::VisitorBlock("2001:db8:1::".parse().expect("an address"))
        );
        assert_eq!(limits[1].ceiling, VISITOR_REQUESTS * IPV6_BLOCK_MULTIPLIER);
        assert!(limits.iter().all(|limit| limit.window == WINDOW_SECONDS));
    }

    #[test]
    fn an_ipv4_website_visitor_gets_one_bucket_even_when_mapped_into_ipv6() {
        let limits = visitor_limits("::ffff:192.0.2.7".parse().expect("an address"));
        assert_eq!(limits.len(), 1);
        assert_eq!(
            limits[0].bucket,
            Bucket::Visitor("192.0.2.7".parse().expect("an address"))
        );
    }

    #[test]
    fn a_website_visitor_never_shares_a_bucket_with_an_anonymous_caller() {
        let address = "2001:db8:1:2::1".parse().ok();
        let visitor = visitor_limits(address.expect("an address"));
        let anonymous = limits_for(None, address, 60);
        assert!(
            visitor
                .iter()
                .all(|limit| anonymous.iter().all(|other| other.bucket != limit.bucket))
        );
    }

    #[test]
    fn an_mcp_call_carries_both_totals_then_its_address_limits() {
        let mcp = McpLimits {
            requests: 50,
            burst: 5,
            address_requests: 7,
        };
        let shape = |limits: Vec<Limit>| -> Vec<(Bucket, u32, i64)> {
            limits
                .iter()
                .map(|limit| (limit.bucket, limit.ceiling, limit.window))
                .collect()
        };
        let v6 = "2001:db8:1:2::9".parse().expect("an address");
        assert_eq!(
            shape(mcp_limits(Some(v6), mcp)),
            vec![
                (Bucket::McpTotal, 50, WINDOW_SECONDS),
                (Bucket::McpBurst, 5, BURST_WINDOW_SECONDS),
                (
                    Bucket::McpIp("2001:db8:1:2::".parse().expect("an address")),
                    7,
                    WINDOW_SECONDS
                ),
                (
                    Bucket::McpBlock("2001:db8:1::".parse().expect("an address")),
                    70,
                    WINDOW_SECONDS
                ),
            ]
        );
        let v4 = mcp_limits(Some("203.0.113.9".parse().expect("an address")), mcp);
        assert_eq!(v4.len(), 3);
        assert_eq!(
            v4[2].bucket,
            Bucket::McpIp("203.0.113.9".parse().expect("an address"))
        );
        let none = mcp_limits(None, mcp);
        assert_eq!((none[2].bucket, none[2].ceiling), (Bucket::McpUnknown, 7));
    }
}
