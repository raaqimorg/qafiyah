use std::net::IpAddr;

use axum::http::HeaderMap;
use ipnet::IpNet;

pub const CLOUDFLARE_CONNECTING_IP_HEADER: &str = "cf-connecting-ip";

const X_FORWARDED_FOR: &str = "x-forwarded-for";

pub fn resolve_client_ip(headers: &HeaderMap) -> Option<IpAddr> {
    cloudflare_client_ip(headers).or_else(|| last_forwarded_hop(headers))
}

pub fn resolve_client_ip_from_peer(
    headers: &HeaderMap,
    peer: Option<IpAddr>,
    trusted: &[IpNet],
) -> Option<IpAddr> {
    match peer {
        Some(peer) if !is_trusted_proxy(peer, trusted) => Some(peer),
        _ => resolve_client_ip(headers),
    }
}

pub fn forwarded_client_ip(
    headers: &HeaderMap,
    peer: Option<IpAddr>,
    trusted: &[IpNet],
) -> Option<IpAddr> {
    match peer {
        Some(peer) if !is_trusted_proxy(peer, trusted) => None,
        _ => cloudflare_client_ip(headers),
    }
}

fn is_trusted_proxy(peer: IpAddr, trusted: &[IpNet]) -> bool {
    trusted.iter().any(|network| network.contains(&peer))
}

fn cloudflare_client_ip(headers: &HeaderMap) -> Option<IpAddr> {
    headers
        .get(CLOUDFLARE_CONNECTING_IP_HEADER)?
        .to_str()
        .ok()?
        .trim()
        .parse()
        .ok()
}

fn last_forwarded_hop(headers: &HeaderMap) -> Option<IpAddr> {
    headers
        .get(X_FORWARDED_FOR)?
        .to_str()
        .ok()?
        .rsplit(',')
        .find_map(|hop| hop.trim().parse().ok())
}

#[cfg(test)]
mod tests {
    use axum::http::{HeaderMap, HeaderValue};

    use super::*;

    fn production() -> Vec<IpNet> {
        vec!["172.27.0.0/24".parse().expect("a network")]
    }

    fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
        let mut map = HeaderMap::new();
        for (name, value) in pairs {
            map.insert(*name, HeaderValue::from_str(value).expect("a valid header"));
        }
        map
    }

    #[test]
    fn cloudflares_header_wins_over_the_forwarded_chain() {
        let map = headers(&[
            ("cf-connecting-ip", "203.0.113.7"),
            ("x-forwarded-for", "198.51.100.1, 192.0.2.1"),
        ]);
        assert_eq!(resolve_client_ip(&map), "203.0.113.7".parse().ok());
    }

    #[test]
    fn the_last_forwarded_hop_is_used_when_cloudflare_is_absent() {
        let map = headers(&[("x-forwarded-for", "198.51.100.1, 192.0.2.1")]);
        assert_eq!(resolve_client_ip(&map), "192.0.2.1".parse().ok());
    }

    #[test]
    fn a_malformed_value_falls_through_to_the_next_source() {
        let map = headers(&[
            ("cf-connecting-ip", "not-an-address"),
            ("x-forwarded-for", "192.0.2.1"),
        ]);
        assert_eq!(resolve_client_ip(&map), "192.0.2.1".parse().ok());
    }

    #[test]
    fn an_unproxied_request_resolves_to_nothing() {
        assert_eq!(resolve_client_ip(&HeaderMap::new()), None);
    }

    #[test]
    fn an_ipv6_client_resolves() {
        let map = headers(&[("cf-connecting-ip", "2001:db8::1")]);
        assert_eq!(resolve_client_ip(&map), "2001:db8::1".parse().ok());
    }

    #[test]
    fn resolution_never_panics_on_arbitrary_header_bytes() {
        let mut rng = crate::test_support::Rng::new(7);
        for _ in 0..3_000 {
            let mut map = HeaderMap::new();
            for name in ["cf-connecting-ip", "x-forwarded-for"] {
                if rng.below(2) == 1 {
                    let len = usize::try_from(rng.below(20)).expect("bounded length");
                    let bytes = rng.bytes(len);
                    if let Ok(value) = HeaderValue::from_bytes(&bytes) {
                        map.insert(name, value);
                    }
                }
            }
            let _ = resolve_client_ip(&map);
        }
    }

    #[test]
    fn a_malformed_last_hop_falls_back_to_an_earlier_hop_pinned_not_endorsed() {
        let map = headers(&[("x-forwarded-for", "198.51.100.1, garbage")]);
        assert_eq!(resolve_client_ip(&map), "198.51.100.1".parse().ok());
    }

    #[test]
    fn a_hop_with_a_port_is_skipped_and_only_the_first_header_line_is_read() {
        let map = headers(&[("x-forwarded-for", "198.51.100.1, 192.0.2.1:8080")]);
        assert_eq!(resolve_client_ip(&map), "198.51.100.1".parse().ok());
        let mut two = HeaderMap::new();
        two.append("cf-connecting-ip", HeaderValue::from_static("203.0.113.1"));
        two.append("cf-connecting-ip", HeaderValue::from_static("203.0.113.2"));
        assert_eq!(resolve_client_ip(&two), "203.0.113.1".parse().ok());
    }

    #[test]
    fn a_trusted_peer_keeps_the_header_address() {
        let map = headers(&[("cf-connecting-ip", "203.0.113.7")]);
        let peer = "172.27.0.9".parse::<IpAddr>().ok();
        assert_eq!(
            resolve_client_ip_from_peer(&map, peer, &production()),
            "203.0.113.7".parse().ok()
        );
    }

    #[test]
    fn an_untrusted_peer_is_bucketed_on_its_own_address() {
        let map = headers(&[("cf-connecting-ip", "203.0.113.7")]);
        let peer = "172.18.0.4".parse::<IpAddr>().ok();
        assert_eq!(resolve_client_ip_from_peer(&map, peer, &production()), peer);
    }

    #[test]
    fn a_missing_peer_falls_back_to_the_header() {
        let map = headers(&[("cf-connecting-ip", "203.0.113.7")]);
        assert_eq!(
            resolve_client_ip_from_peer(&map, None, &production()),
            "203.0.113.7".parse().ok()
        );
    }

    #[test]
    fn a_forwarded_address_is_read_from_a_trusted_peer_or_a_missing_one() {
        let map = headers(&[("cf-connecting-ip", "2001:db8::7")]);
        let peer = "172.27.0.9".parse::<IpAddr>().ok();
        assert_eq!(
            forwarded_client_ip(&map, peer, &production()),
            "2001:db8::7".parse().ok()
        );
        assert_eq!(
            forwarded_client_ip(&map, None, &production()),
            "2001:db8::7".parse().ok()
        );
    }

    #[test]
    fn an_untrusted_peer_never_forwards_an_address_not_even_its_own() {
        let map = headers(&[("cf-connecting-ip", "2001:db8::7")]);
        let peer = "127.0.0.1".parse::<IpAddr>().ok();
        assert_eq!(forwarded_client_ip(&map, peer, &production()), None);
        assert_eq!(
            forwarded_client_ip(&HeaderMap::new(), peer, &production()),
            None
        );
    }

    #[test]
    fn a_forwarded_address_is_never_read_from_x_forwarded_for() {
        let map = headers(&[("x-forwarded-for", "2001:db8::7")]);
        let peer = "172.27.0.9".parse::<IpAddr>().ok();
        assert_eq!(forwarded_client_ip(&map, peer, &production()), None);
    }

    #[test]
    fn a_trusted_peer_without_a_forwarding_header_forwards_nothing() {
        let peer = "172.27.0.9".parse::<IpAddr>().ok();
        assert_eq!(
            forwarded_client_ip(&HeaderMap::new(), peer, &production()),
            None
        );
    }

    #[test]
    fn a_peer_outside_the_configured_ranges_is_not_trusted() {
        let map = headers(&[("cf-connecting-ip", "203.0.113.7")]);
        let dev_backend = "172.26.0.5".parse::<IpAddr>().ok();
        assert_eq!(
            resolve_client_ip_from_peer(&map, dev_backend, &production()),
            dev_backend
        );
        assert_eq!(forwarded_client_ip(&map, dev_backend, &production()), None);
    }

    #[test]
    fn with_no_configured_ranges_no_peer_is_trusted() {
        let map = headers(&[("cf-connecting-ip", "203.0.113.7")]);
        let peer = "172.27.0.9".parse::<IpAddr>().ok();
        assert_eq!(resolve_client_ip_from_peer(&map, peer, &[]), peer);
        assert_eq!(forwarded_client_ip(&map, peer, &[]), None);
    }

    #[test]
    fn an_ipv6_peer_is_trusted_only_inside_a_configured_ipv6_range() {
        let map = headers(&[("cf-connecting-ip", "203.0.113.7")]);
        let peer = "2001:db8::1".parse::<IpAddr>().ok();
        assert_eq!(resolve_client_ip_from_peer(&map, peer, &production()), peer);
        let ipv6: Vec<IpNet> = vec!["2001:db8::/32".parse().expect("a network")];
        assert_eq!(
            resolve_client_ip_from_peer(&map, peer, &ipv6),
            "203.0.113.7".parse().ok()
        );
    }
}
