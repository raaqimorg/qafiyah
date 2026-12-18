use std::net::{IpAddr, Ipv6Addr};

use crate::features::accounts::api_keys::types::ApiKeyClient;

pub const SECONDS_PER_HOUR: i64 = 3600;
pub const PER_SECOND_WINDOW_SECONDS: i64 = 1;
pub const IPV6_BLOCK_MULTIPLIER: u32 = 10;
pub const API_KEY_LOOKUP_HOURLY_REQUEST_LIMIT: u32 = 300;
pub const VISITOR_HOURLY_REQUEST_LIMIT: u32 = 3_600;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Bucket {
    UserHourly(i64),
    UserPerSecond(i64),
    UserIp(IpAddr),
    UserIpv6Block(Ipv6Addr),
    ApiKeyLookupIp(IpAddr),
    ApiKeyLookupIpv6Block(Ipv6Addr),
    ApiKeyLookupUnknownIp,
    AnonymousIp(IpAddr),
    AnonymousIpv6Block(Ipv6Addr),
    VisitorIp(IpAddr),
    VisitorIpv6Block(Ipv6Addr),
    AnonymousUnknownIp,
    McpHourly,
    McpPerSecond,
    McpIp(IpAddr),
    McpIpv6Block(Ipv6Addr),
    McpUnknownIp,
}

impl Bucket {
    pub(super) fn is_shared(self) -> bool {
        matches!(
            self,
            Self::ApiKeyLookupUnknownIp
                | Self::AnonymousUnknownIp
                | Self::McpHourly
                | Self::McpPerSecond
                | Self::McpUnknownIp
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct McpRequestLimits {
    pub hourly_request_limit: u32,
    pub per_second_request_limit: u32,
    pub hourly_ip_request_limit: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct RequestLimit {
    pub bucket: Bucket,
    pub limit: u32,
    pub window_seconds: i64,
}

pub(super) fn bucket_ip(ip: IpAddr) -> IpAddr {
    match ip.to_canonical() {
        IpAddr::V4(v4) => IpAddr::V4(v4),
        IpAddr::V6(v6) => {
            let [a, b, c, d, ..] = v6.segments();
            IpAddr::V6(Ipv6Addr::new(a, b, c, d, 0, 0, 0, 0))
        }
    }
}

pub(super) fn ipv6_slash_48(ip: Ipv6Addr) -> Ipv6Addr {
    let [a, b, c, ..] = ip.segments();
    Ipv6Addr::new(a, b, c, 0, 0, 0, 0, 0)
}

pub(super) fn visitor_request_limits(address: IpAddr) -> Vec<RequestLimit> {
    let address = bucket_ip(address);
    let mut limits = vec![RequestLimit {
        bucket: Bucket::VisitorIp(address),
        limit: VISITOR_HOURLY_REQUEST_LIMIT,
        window_seconds: SECONDS_PER_HOUR,
    }];
    if let IpAddr::V6(v6) = address {
        limits.push(RequestLimit {
            bucket: Bucket::VisitorIpv6Block(ipv6_slash_48(v6)),
            limit: VISITOR_HOURLY_REQUEST_LIMIT.saturating_mul(IPV6_BLOCK_MULTIPLIER),
            window_seconds: SECONDS_PER_HOUR,
        });
    }
    limits
}

pub(super) fn mcp_request_limits_for(
    address: Option<IpAddr>,
    mcp: McpRequestLimits,
) -> Vec<RequestLimit> {
    let address = address.map(bucket_ip);
    let mut limits = vec![
        RequestLimit {
            bucket: Bucket::McpHourly,
            limit: mcp.hourly_request_limit,
            window_seconds: SECONDS_PER_HOUR,
        },
        RequestLimit {
            bucket: Bucket::McpPerSecond,
            limit: mcp.per_second_request_limit,
            window_seconds: PER_SECOND_WINDOW_SECONDS,
        },
        RequestLimit {
            bucket: address.map_or(Bucket::McpUnknownIp, Bucket::McpIp),
            limit: mcp.hourly_ip_request_limit,
            window_seconds: SECONDS_PER_HOUR,
        },
    ];
    if let Some(IpAddr::V6(v6)) = address {
        limits.push(RequestLimit {
            bucket: Bucket::McpIpv6Block(ipv6_slash_48(v6)),
            limit: mcp
                .hourly_ip_request_limit
                .saturating_mul(IPV6_BLOCK_MULTIPLIER),
            window_seconds: SECONDS_PER_HOUR,
        });
    }
    limits
}

pub(super) fn mcp_request_limit_name(bucket: Bucket) -> &'static str {
    if bucket == Bucket::McpHourly {
        "hourly"
    } else if bucket == Bucket::McpPerSecond {
        "per_second"
    } else {
        "ip"
    }
}

pub(super) fn request_limits_for_client(
    client: Option<ApiKeyClient>,
    address: Option<IpAddr>,
    anonymous_hourly_request_limit: u32,
) -> Vec<RequestLimit> {
    let address = address.map(bucket_ip);
    let Some(client) = client else {
        let mut limits = vec![RequestLimit {
            bucket: address.map_or(Bucket::AnonymousUnknownIp, Bucket::AnonymousIp),
            limit: anonymous_hourly_request_limit,
            window_seconds: SECONDS_PER_HOUR,
        }];
        if let Some(IpAddr::V6(v6)) = address {
            limits.push(RequestLimit {
                bucket: Bucket::AnonymousIpv6Block(ipv6_slash_48(v6)),
                limit: anonymous_hourly_request_limit.saturating_mul(IPV6_BLOCK_MULTIPLIER),
                window_seconds: SECONDS_PER_HOUR,
            });
        }
        return limits;
    };

    let mut limits = vec![
        RequestLimit {
            bucket: Bucket::UserHourly(client.user_id),
            limit: client.hourly_request_limit,
            window_seconds: SECONDS_PER_HOUR,
        },
        RequestLimit {
            bucket: Bucket::UserPerSecond(client.user_id),
            limit: client.per_second_request_limit,
            window_seconds: PER_SECOND_WINDOW_SECONDS,
        },
    ];
    if let (Some(address), Some(hourly_ip_request_limit)) =
        (address, client.hourly_ip_request_limit)
    {
        limits.push(RequestLimit {
            bucket: Bucket::UserIp(address),
            limit: hourly_ip_request_limit,
            window_seconds: SECONDS_PER_HOUR,
        });
        if let IpAddr::V6(v6) = address {
            limits.push(RequestLimit {
                bucket: Bucket::UserIpv6Block(ipv6_slash_48(v6)),
                limit: hourly_ip_request_limit.saturating_mul(IPV6_BLOCK_MULTIPLIER),
                window_seconds: SECONDS_PER_HOUR,
            });
        }
    }
    limits
}

pub(super) fn api_key_lookup_request_limits(address: Option<IpAddr>) -> Vec<RequestLimit> {
    let address = address.map(bucket_ip);
    let mut limits = vec![RequestLimit {
        bucket: address.map_or(Bucket::ApiKeyLookupUnknownIp, Bucket::ApiKeyLookupIp),
        limit: API_KEY_LOOKUP_HOURLY_REQUEST_LIMIT,
        window_seconds: SECONDS_PER_HOUR,
    }];
    if let Some(IpAddr::V6(v6)) = address {
        limits.push(RequestLimit {
            bucket: Bucket::ApiKeyLookupIpv6Block(ipv6_slash_48(v6)),
            limit: API_KEY_LOOKUP_HOURLY_REQUEST_LIMIT.saturating_mul(IPV6_BLOCK_MULTIPLIER),
            window_seconds: SECONDS_PER_HOUR,
        });
    }
    limits
}

#[cfg(test)]
mod tests {
    use super::*;

    fn client(hourly_ip_request_limit: Option<u32>) -> ApiKeyClient {
        ApiKeyClient {
            api_key_id: 7,
            user_id: 1,
            hourly_request_limit: 500,
            per_second_request_limit: 10,
            hourly_ip_request_limit,
        }
    }

    fn anonymous_bucket(ip: &str) -> Bucket {
        request_limits_for_client(None, ip.parse().ok(), 60)[0].bucket
    }

    #[test]
    fn an_unresolvable_ip_omits_the_ip_limit() {
        assert_eq!(
            request_limits_for_client(Some(client(Some(1_500))), None, 60).len(),
            2
        );
        let address = IpAddr::from([192, 0, 2, 1]);
        assert_eq!(
            request_limits_for_client(Some(client(Some(1_500))), Some(address), 60).len(),
            3
        );
    }

    #[test]
    fn a_plan_without_an_ip_request_limit_is_never_ip_bucketed() {
        let address = IpAddr::from([192, 0, 2, 1]);
        let limits = request_limits_for_client(Some(client(None)), Some(address), 60);
        assert_eq!(limits.len(), 2);
        assert_eq!(limits[0].bucket, Bucket::UserHourly(1));
        assert_eq!(limits[1].bucket, Bucket::UserPerSecond(1));
    }

    #[test]
    fn a_plans_ip_request_limit_is_used_verbatim() {
        let address = IpAddr::from([192, 0, 2, 1]);
        let limits = request_limits_for_client(Some(client(Some(1_500))), Some(address), 60);
        assert_eq!(limits[0].limit, 500);
        assert_eq!(limits[1].limit, 10);
        assert_eq!(limits[2].limit, 1_500);
        assert_eq!(limits[2].bucket, Bucket::UserIp(address));
    }

    #[test]
    fn an_api_key_ipv6_client_also_gets_a_slash_48_request_limit() {
        let address: IpAddr = "2001:db8:1:2::9".parse().expect("an address");
        let limits = request_limits_for_client(Some(client(Some(1_500))), Some(address), 60);
        assert_eq!(limits.len(), 4);
        assert_eq!(
            limits[3].bucket,
            Bucket::UserIpv6Block("2001:db8:1::".parse().expect("an address"))
        );
        assert_eq!(limits[3].limit, 1_500 * IPV6_BLOCK_MULTIPLIER);
    }

    #[test]
    fn an_anonymous_client_gets_one_ip_limit() {
        let address = IpAddr::from([192, 0, 2, 1]);
        let limits = request_limits_for_client(None, Some(address), 60);
        assert_eq!(limits.len(), 1);
        assert_eq!(limits[0].limit, 60);
        assert_eq!(limits[0].bucket, Bucket::AnonymousIp(address));
    }

    #[test]
    fn ipv6_clients_in_one_slash_64_share_a_bucket() {
        assert_eq!(
            anonymous_bucket("2001:db8:1:2::1"),
            anonymous_bucket("2001:db8:1:2:ffff:ffff:ffff:ffff")
        );
        assert_eq!(
            anonymous_bucket("2001:db8:1:2::1"),
            Bucket::AnonymousIp("2001:db8:1:2::".parse().expect("an address"))
        );
    }

    #[test]
    fn ipv6_clients_in_different_slash_64s_do_not_share_a_bucket() {
        assert_ne!(
            anonymous_bucket("2001:db8:1:2::1"),
            anonymous_bucket("2001:db8:1:3::1")
        );
    }

    #[test]
    fn an_ipv4_mapped_ip_shares_the_ipv4_bucket() {
        assert_eq!(
            anonymous_bucket("::ffff:192.0.2.7"),
            anonymous_bucket("192.0.2.7")
        );
    }

    #[test]
    fn an_api_key_clients_ip_limit_is_also_bucketed_by_slash_64() {
        let limits = request_limits_for_client(
            Some(client(Some(1_500))),
            "2001:db8:1:2::1".parse().ok(),
            60,
        );
        assert_eq!(
            limits[2].bucket,
            Bucket::UserIp("2001:db8:1:2::".parse().expect("an address"))
        );
    }

    #[test]
    fn an_anonymous_ipv6_client_also_shares_ten_times_the_allowance_with_its_slash_48() {
        let limits = request_limits_for_client(None, "2001:db8:1:2::1".parse().ok(), 60);
        assert_eq!(limits.len(), 2);
        assert_eq!(
            limits[1].bucket,
            Bucket::AnonymousIpv6Block("2001:db8:1::".parse().expect("an address"))
        );
        assert_eq!(limits[1].limit, 600);
    }

    #[test]
    fn ipv4_and_api_key_clients_get_no_slash_48_limit() {
        assert_eq!(
            request_limits_for_client(None, "192.0.2.7".parse().ok(), 60).len(),
            1
        );
        let keyed = request_limits_for_client(
            Some(client(Some(1_500))),
            "2001:db8:1:2::1".parse().ok(),
            60,
        );
        assert!(
            keyed
                .iter()
                .all(|limit| !matches!(limit.bucket, Bucket::AnonymousIpv6Block(_)))
        );
    }

    #[test]
    fn a_website_visitor_is_bucketed_by_slash_64_and_shares_its_slash_48() {
        let limits = visitor_request_limits("2001:db8:1:2::1".parse().expect("an address"));
        assert_eq!(limits.len(), 2);
        assert_eq!(
            limits[0].bucket,
            Bucket::VisitorIp("2001:db8:1:2::".parse().expect("an address"))
        );
        assert_eq!(limits[0].limit, VISITOR_HOURLY_REQUEST_LIMIT);
        assert_eq!(
            limits[1].bucket,
            Bucket::VisitorIpv6Block("2001:db8:1::".parse().expect("an address"))
        );
        assert_eq!(
            limits[1].limit,
            VISITOR_HOURLY_REQUEST_LIMIT * IPV6_BLOCK_MULTIPLIER
        );
        assert!(
            limits
                .iter()
                .all(|limit| limit.window_seconds == SECONDS_PER_HOUR)
        );
    }

    #[test]
    fn an_ipv4_website_visitor_gets_one_bucket_even_when_mapped_into_ipv6() {
        let limits = visitor_request_limits("::ffff:192.0.2.7".parse().expect("an address"));
        assert_eq!(limits.len(), 1);
        assert_eq!(
            limits[0].bucket,
            Bucket::VisitorIp("192.0.2.7".parse().expect("an address"))
        );
    }

    #[test]
    fn a_website_visitor_never_shares_a_bucket_with_an_anonymous_caller() {
        let address = "2001:db8:1:2::1".parse().ok();
        let visitor = visitor_request_limits(address.expect("an address"));
        let anonymous = request_limits_for_client(None, address, 60);
        assert!(
            visitor
                .iter()
                .all(|limit| anonymous.iter().all(|other| other.bucket != limit.bucket))
        );
    }

    #[test]
    fn an_mcp_call_carries_both_totals_then_its_ip_limits() {
        let mcp = McpRequestLimits {
            hourly_request_limit: 50,
            per_second_request_limit: 5,
            hourly_ip_request_limit: 7,
        };
        let shape = |limits: Vec<RequestLimit>| -> Vec<(Bucket, u32, i64)> {
            limits
                .iter()
                .map(|limit| (limit.bucket, limit.limit, limit.window_seconds))
                .collect()
        };
        let v6 = "2001:db8:1:2::9".parse().expect("an address");
        assert_eq!(
            shape(mcp_request_limits_for(Some(v6), mcp)),
            vec![
                (Bucket::McpHourly, 50, SECONDS_PER_HOUR),
                (Bucket::McpPerSecond, 5, PER_SECOND_WINDOW_SECONDS),
                (
                    Bucket::McpIp("2001:db8:1:2::".parse().expect("an address")),
                    7,
                    SECONDS_PER_HOUR
                ),
                (
                    Bucket::McpIpv6Block("2001:db8:1::".parse().expect("an address")),
                    70,
                    SECONDS_PER_HOUR
                ),
            ]
        );
        let v4 = mcp_request_limits_for(Some("203.0.113.9".parse().expect("an address")), mcp);
        assert_eq!(v4.len(), 3);
        assert_eq!(
            v4[2].bucket,
            Bucket::McpIp("203.0.113.9".parse().expect("an address"))
        );
        let none = mcp_request_limits_for(None, mcp);
        assert_eq!((none[2].bucket, none[2].limit), (Bucket::McpUnknownIp, 7));
    }
}
