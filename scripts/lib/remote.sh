#!/usr/bin/env bash

REMOTE_HOST="${REMOTE_HOST:-qafiyah}"
REMOTE_DIR="${REMOTE_DIR:-/opt/qafiyah}"
PUBLIC_SITE_URL="${PUBLIC_SITE_URL:-https://qafiyah.com}"
PUBLIC_API_URL="${PUBLIC_API_URL:-https://api.qafiyah.com}"

remote_exec() {
  local helpers="" script
  if (($# > 0)); then helpers="$(cat -- "$@")" || return 1; fi
  script="$(cat)" || return 1
  printf '%s\nREMOTE_DIR=%q\n%s\n' "${helpers}" "${REMOTE_DIR}" "${script}" | ssh "$REMOTE_HOST" 'script=$(mktemp) && cat >"$script" && bash "$script" </dev/null; status=$?; rm -f "$script"; exit "$status"'
}

require_images() {
  local sha="$1" state
  if ! command -v gh >/dev/null; then
    echo "⚠ the GitHub CLI (gh) is missing, so the Images run of ${sha:0:7} is not checked; the pull fails if its images are missing" >&2
    return 0
  fi
  state="$(gh run list --workflow images.yml --commit "${sha}" --limit 1 \
    --json status,conclusion --jq '.[0] | "\(.status) \(.conclusion)"' 2>/dev/null || true)"
  case "${state}" in
    "completed success") echo "✓ the images for ${sha:0:7} are in GHCR" ;;
    completed*) echo "✗ the Images run failed for ${sha:0:7} (${state#completed }); run it again with: gh workflow run images.yml --ref main" >&2; exit 1 ;;
    "" | "null null") echo "✗ no Images run found for ${sha:0:7}; it starts on each push to main" >&2; exit 1 ;;
    *) echo "✗ the Images run for ${sha:0:7} is still going; try again once it passes (gh run watch)" >&2; exit 1 ;;
  esac
}

verified_image_digest() {
  local service="$1" sha="$2"
  gh attestation verify "oci://ghcr.io/raaqimorg/qafiyah-${service}:${sha}" \
    --repo raaqimorg/qafiyah \
    --signer-workflow raaqimorg/qafiyah/.github/workflows/images.yml \
    --source-ref refs/heads/main \
    --deny-self-hosted-runners \
    --format json --jq '.[0].verificationResult.statement.subject[0].digest.sha256'
}

verify_images() {
  local sha="$1" service digest
  shift
  command -v gh >/dev/null || { echo "✗ the GitHub CLI (gh) is needed to verify the images" >&2; exit 1; }
  for service in "$@"; do
    digest="$(verified_image_digest "${service}" "${sha}" 2>/dev/null || true)"
    if [[ ! "${digest}" =~ ^[0-9a-f]{64}$ ]]; then
      echo "✗ the ${service} image of ${sha:0:7} has no attestation from images.yml on main" >&2
      exit 1
    fi
    echo "✓ the ${service} image of ${sha:0:7} is sha256:${digest:0:12}, attested by images.yml on main" >&2
    printf 'verified_images+=(%q)\n' "${service}@sha256:${digest}"
  done
}

check_public_health() {
  echo ""
  echo "→ public health check (through Cloudflare to the API and database)"
  local url
  for url in "${PUBLIC_SITE_URL}/api/v1/poems/random?option=slug" "${PUBLIC_API_URL}/v1/poems/random?option=slug"; do
    if ! curl -fsS --retry 5 --retry-all-errors --retry-delay 3 --max-time 15 -o /dev/null "$url"; then
      echo "✗ ${url} is not answering 200: check the stack now (docker compose ps on ${REMOTE_HOST})" >&2
      return 1
    fi
    echo "  ${url} ok"
  done
}
