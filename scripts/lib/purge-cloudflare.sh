#!/usr/bin/env bash

purge_cloudflare_cache() {
  echo ""
  echo "→ purging the Cloudflare cache (cached pages still point at the previous build's scripts and data)"
  local zone_id purge_token purge_result=""
  zone_id=$(grep -E '^CLOUDFLARE_ZONE_ID=' .env | cut -d= -f2- || true)
  purge_token=$(grep -E '^CLOUDFLARE_CACHE_PURGE_TOKEN=' .env | cut -d= -f2- || true)
  if [ -n "$zone_id" ] && [ -n "$purge_token" ]; then
    purge_result=$(printf 'header = "Authorization: Bearer %s"\n' "$purge_token" |
      curl -sS --config - -X POST "https://api.cloudflare.com/client/v4/zones/${zone_id}/purge_cache" \
        -H 'Content-Type: application/json' --data '{"purge_everything":true}' || true)
  fi
  case "$purge_result" in
    *'"success":true'*) echo "  cloudflare cache purged" ;;
    *)
      echo "✗ Cloudflare purge failed: purge everything in the Cloudflare dashboard now, or cached pages will keep the previous build and data" >&2
      echo "  response: ${purge_result:-none (CLOUDFLARE_ZONE_ID or CLOUDFLARE_CACHE_PURGE_TOKEN missing from .env)}" >&2
      exit 1
      ;;
  esac
}
